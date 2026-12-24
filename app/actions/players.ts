"use server";

import { revalidatePath } from "next/cache";
import { clearCache } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { onboardTrackedPlayer } from "@/lib/riot";
import { isValidPlatform } from "@/lib/riot/regions";
import {
  logSyncRun,
  syncAllCooldownSeconds,
  syncAllPlayers,
  syncOneTrackedPlayer,
  type SyncAllResult,
} from "@/lib/sync";
import type { AddPlayerInput } from "@/types/riot";

export type AddPlayerResult =
  | { ok: true; playerId: string; message: string }
  | { ok: false; error: string };

export async function addTrackedPlayer(
  gameName: string,
  tagLine: string,
  region: string
): Promise<AddPlayerResult> {
  const trimmedGameName = gameName.trim();
  const trimmedTagLine = tagLine.trim();
  const trimmedRegion = region.trim().toLowerCase();
  if (!trimmedGameName || !trimmedTagLine || !trimmedRegion) {
    return { ok: false, error: "Game name, tag line and region are required." };
  }
  if (!isValidPlatform(trimmedRegion)) {
    return { ok: false, error: `Unknown region: ${region}. Use e.g. na1, euw1, kr.` };
  }

  try {
    const input: AddPlayerInput = {
      gameName: trimmedGameName,
      tagLine: trimmedTagLine,
      region: trimmedRegion,
    };
    const { id } = await onboardTrackedPlayer(input);
    revalidatePath("/dashboard");
    revalidatePath("/players");
    return { ok: true, playerId: id, message: "Player added. Sync to fetch rank and matches." };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to add player.";
    return { ok: false, error: message };
  } finally {
    // Also after a failure: the player may have been saved before it.
    clearCache();
  }
}

/** Minimum gap between manual syncs of the same player (protects the Riot rate limit). */
const MANUAL_SYNC_COOLDOWN_MS = 2 * 60 * 1000;

export type SyncPlayerResult =
  | { ok: true; matchesAdded: number; skippedDueToLock?: boolean }
  | { ok: false; error: string };

export async function syncTrackedPlayer(
  trackedPlayerId: string
): Promise<SyncPlayerResult> {
  const startedAt = new Date();
  try {
    const player = await prisma.trackedPlayer.findUnique({
      where: { id: trackedPlayerId },
      select: { lastSyncedAt: true },
    });
    if (!player) return { ok: false, error: "Player not found." };
    if (player.lastSyncedAt) {
      const waitMs = player.lastSyncedAt.getTime() + MANUAL_SYNC_COOLDOWN_MS - Date.now();
      if (waitMs > 0) {
        return {
          ok: false,
          error: `Synced recently — try again in ${Math.ceil(waitMs / 1000)}s.`,
        };
      }
    }

    const outcome = await syncOneTrackedPlayer(trackedPlayerId);
    if (outcome.status === "failed") {
      await logSyncRun("MANUAL_PLAYER", { ok: false, playersSynced: 0, matchesAdded: 0, error: outcome.error }, startedAt);
      return { ok: false, error: outcome.error };
    }

    revalidatePath("/dashboard");
    revalidatePath("/players");
    revalidatePath(`/players/${trackedPlayerId}`);
    if (outcome.status === "skipped-locked") {
      return { ok: true, matchesAdded: 0, skippedDueToLock: true };
    }
    await logSyncRun("MANUAL_PLAYER", { ok: true, playersSynced: 1, matchesAdded: outcome.matchesAdded }, startedAt);
    return { ok: true, matchesAdded: outcome.matchesAdded };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed.";
    return { ok: false, error: message };
  }
}

/** The "Sync all" button. Cron calls `syncAllPlayers` directly and has no cooldown. */
export async function syncAllTrackedPlayers(): Promise<SyncAllResult> {
  const waitSeconds = await syncAllCooldownSeconds();
  if (waitSeconds > 0) {
    return { ok: false, error: `Synced recently — try again in ${waitSeconds}s.` };
  }
  return syncAllPlayers("MANUAL_ALL");
}
