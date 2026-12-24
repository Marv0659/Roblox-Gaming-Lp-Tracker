/**
 * Sync runs: one player, the whole roster, or the next player in the cron rotation.
 * Handles per-player leases, the SyncLog and cache revalidation; Riot calls live in lib/riot.
 * Not a "use server" file on purpose: only app/actions exposes entry points to the browser.
 */

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { clearCache } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { syncPlayer, type SyncPlayerOptions } from "@/lib/riot";

const SYNC_LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type SyncTrigger = "CRON_ALL" | "CRON_STEP" | "MANUAL_ALL" | "MANUAL_PLAYER";

/**
 * Writes a SyncLog row around a sync run. Logging failures never fail the sync itself.
 * Every sync run ends here, so this is also where cached pages are thrown away.
 */
export async function logSyncRun(
  trigger: SyncTrigger,
  result: { ok: boolean; playersSynced: number; matchesAdded: number; error?: string },
  startedAt: Date
): Promise<void> {
  try {
    await prisma.syncLog.create({
      data: {
        trigger,
        startedAt,
        finishedAt: new Date(),
        ok: result.ok,
        playersSynced: result.playersSynced,
        matchesAdded: result.matchesAdded,
        error: result.error?.slice(0, 2000),
      },
    });
    // The step cron writes a row per run, so drop old ones.
    await prisma.syncLog.deleteMany({
      where: { startedAt: { lt: new Date(Date.now() - SYNC_LOG_RETENTION_MS) } },
    });
  } catch (e) {
    console.error("Failed to write SyncLog", e);
  }
  clearCache();
}

const PLAYER_SYNC_LEASE_MS = 4 * 60 * 1000;

/** Returns the lease owner when taken, or null when another sync holds it. */
async function acquirePlayerSyncLease(playerId: string): Promise<string | null> {
  const owner = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PLAYER_SYNC_LEASE_MS);

  // Takes the lease if it's free or expired; affects 0 rows when another sync holds it.
  const taken = await prisma.$executeRaw`
      INSERT INTO "PlayerSyncLease" ("playerId", "owner", "createdAt", "expiresAt")
      VALUES (${playerId}, ${owner}, ${now}, ${expiresAt})
      ON CONFLICT ("playerId") DO UPDATE
      SET "owner" = EXCLUDED."owner", "createdAt" = EXCLUDED."createdAt", "expiresAt" = EXCLUDED."expiresAt"
      WHERE "PlayerSyncLease"."expiresAt" < EXCLUDED."createdAt"
  `;
  return taken > 0 ? owner : null;
}

async function releasePlayerSyncLease(playerId: string, owner: string): Promise<void> {
  await prisma.$executeRaw`
    DELETE FROM "PlayerSyncLease"
    WHERE "playerId" = ${playerId}
      AND "owner" = ${owner}
  `;
}

type SyncOneOutcome =
  | { status: "synced"; matchesAdded: number }
  | { status: "skipped-locked" }
  | { status: "failed"; error: string };

export async function syncOneTrackedPlayer(
  trackedPlayerId: string,
  options?: SyncPlayerOptions
): Promise<SyncOneOutcome> {
  let owner: string | null;
  try {
    owner = await acquirePlayerSyncLease(trackedPlayerId);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not acquire sync lease.";
    return { status: "failed", error: message };
  }

  if (!owner) {
    return { status: "skipped-locked" };
  }

  try {
    const { matchesAdded } = await syncPlayer(trackedPlayerId, options);
    return { status: "synced", matchesAdded };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed.";
    return { status: "failed", error: message };
  } finally {
    await releasePlayerSyncLease(trackedPlayerId, owner);
  }
}

export type SyncAllResult =
  | {
      ok: true;
      playersSynced: number;
      playersSkipped: number;
      totalMatchesAdded: number;
      /** Players that failed while others synced fine. */
      errors: string[];
    }
  | {
      ok: false;
      error: string;
      playersSynced?: number;
      playersSkipped?: number;
      totalMatchesAdded?: number;
      errors?: string[];
    };

/**
 * Match details per player per bulk/cron run. Keeps a cron step within its 30s timeout and the
 * roster within Riot's personal key limits; a player with more waiting continues next run.
 */
const BULK_MAX_DOWNLOADS = 25;
/** Shared batch concurrency; keep conservative for Riot personal key limits. */
const SYNC_ALL_CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.SYNC_ALL_CONCURRENCY ?? "4", 10) || 4
);

const bulkSyncOptions: SyncPlayerOptions = { maxDownloads: BULK_MAX_DOWNLOADS };

/** Minimum gap between manual "Sync all" runs (protects the Riot rate limit). */
const MANUAL_SYNC_ALL_COOLDOWN_MS = 2 * 60 * 1000;

/** Seconds until a manual "Sync all" is allowed again; 0 when it is. */
export async function syncAllCooldownSeconds(): Promise<number> {
  const last = await prisma.syncLog
    .findFirst({ where: { trigger: "MANUAL_ALL" }, orderBy: { startedAt: "desc" } })
    .catch(() => null);
  if (!last) return 0;
  const waitMs = last.startedAt.getTime() + MANUAL_SYNC_ALL_COOLDOWN_MS - Date.now();
  return Math.max(0, Math.ceil(waitMs / 1000));
}

/**
 * Syncs every tracked player with lighter caps and conservative concurrency.
 *
 * **If this still times out or you want scale:** move work off the request thread — e.g.
 * a DB-backed job queue + worker, Vercel Cron calling an internal route that syncs *one*
 * player per run (cursor in DB), or Inngest/Trigger.dev with delays. The Riot client already
 * retries 429s; incremental match sync reduces call volume on every run after the first.
 */
export async function syncAllPlayers(
  trigger: "CRON_ALL" | "MANUAL_ALL"
): Promise<SyncAllResult> {
  const startedAt = new Date();
  const result = await runSyncAll();
  await logSyncRun(
    trigger,
    {
      ok: result.ok,
      playersSynced: result.playersSynced ?? 0,
      matchesAdded: result.totalMatchesAdded ?? 0,
      error: result.ok
        ? result.errors.join("\n") || undefined
        : [result.error, ...(result.errors ?? [])].join("\n"),
    },
    startedAt
  );
  return result;
}

async function runSyncAll(): Promise<SyncAllResult> {
  try {
    const players = await prisma.trackedPlayer.findMany({
      select: { id: true, gameName: true },
    });

    if (players.length === 0) {
      return { ok: true, playersSynced: 0, playersSkipped: 0, totalMatchesAdded: 0, errors: [] };
    }

    let totalMatchesAdded = 0;
    let playersSynced = 0;
    let playersSkipped = 0;
    const errors: string[] = [];

    const concurrency = Math.min(SYNC_ALL_CONCURRENCY, players.length);
    let cursor = 0;

    const workers = Array.from({ length: concurrency }, async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= players.length) break;

        const { id, gameName } = players[index]!;
        const outcome = await syncOneTrackedPlayer(id, bulkSyncOptions);

        if (outcome.status === "synced") {
          playersSynced += 1;
          totalMatchesAdded += outcome.matchesAdded;
          continue;
        }
        if (outcome.status === "skipped-locked") {
          playersSkipped += 1;
          continue;
        }
        errors.push(`${gameName}: ${outcome.error}`);
      }
    });

    await Promise.all(workers);

    revalidatePath("/dashboard");
    revalidatePath("/players");
    for (const { id } of players) {
      revalidatePath(`/players/${id}`);
    }

    if (playersSynced === 0 && playersSkipped === 0) {
      return {
        ok: false,
        error: "All syncs failed.",
        playersSynced: 0,
        playersSkipped: 0,
        totalMatchesAdded: 0,
        errors,
      };
    }

    return {
      ok: true,
      playersSynced,
      playersSkipped,
      totalMatchesAdded,
      errors,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync all failed.";
    return { ok: false, error: message };
  }
}

const CRON_CURSOR_ID = "singleton";

export type SyncNextPlayerResult =
  | {
      ok: true;
      matchesAdded: number;
      skippedDueToLock?: boolean;
      playerId: string;
      gameName: string;
      step: number;
      total: number;
    }
  | { ok: false; error: string };

/**
 * Sync exactly one tracked player (next in rotation), for short cron timeouts (e.g. 30s).
 * Persists cursor in `CronSyncState` so each cron tick advances through the roster.
 */
export async function syncNextPlayerForCron(): Promise<SyncNextPlayerResult> {
  const startedAt = new Date();
  const result = await runSyncNextPlayer();
  await logSyncRun(
    "CRON_STEP",
    result.ok
      ? { ok: true, playersSynced: result.total > 0 && !result.skippedDueToLock ? 1 : 0, matchesAdded: result.matchesAdded }
      : { ok: false, playersSynced: 0, matchesAdded: 0, error: result.error },
    startedAt
  );
  return result;
}

async function runSyncNextPlayer(): Promise<SyncNextPlayerResult> {
  try {
    const players = await prisma.trackedPlayer.findMany({
      select: { id: true, gameName: true },
      orderBy: { id: "asc" },
    });

    if (players.length === 0) {
      return {
        ok: true,
        matchesAdded: 0,
        playerId: "",
        gameName: "",
        step: 0,
        total: 0,
      };
    }

    let nextIndex = 0;
    const state = await prisma.cronSyncState.findUnique({ where: { id: CRON_CURSOR_ID } });
    if (state?.lastPlayerId) {
      const idx = players.findIndex((p) => p.id === state.lastPlayerId);
      nextIndex = idx >= 0 ? (idx + 1) % players.length : 0;
    }

    const target = players[nextIndex]!;

    // Move on before syncing: a player that keeps failing or times out must not block the rest.
    await prisma.cronSyncState.upsert({
      where: { id: CRON_CURSOR_ID },
      create: { id: CRON_CURSOR_ID, lastPlayerId: target.id },
      update: { lastPlayerId: target.id },
    });

    const outcome = await syncOneTrackedPlayer(target.id, bulkSyncOptions);
    if (outcome.status === "failed") {
      return { ok: false, error: `${target.gameName}: ${outcome.error}` };
    }

    revalidatePath("/dashboard");
    revalidatePath("/players");
    revalidatePath(`/players/${target.id}`);

    return {
      ok: true,
      matchesAdded: outcome.status === "synced" ? outcome.matchesAdded : 0,
      ...(outcome.status === "skipped-locked" ? { skippedDueToLock: true } : {}),
      playerId: target.id,
      gameName: target.gameName,
      step: nextIndex + 1,
      total: players.length,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync step failed.";
    return { ok: false, error: message };
  }
}
