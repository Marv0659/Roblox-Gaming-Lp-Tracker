/**
 * Riot API service layer — use only on the server.
 * - Onboard: resolve Riot ID to puuid/summoner and create TrackedPlayer.
 * - Sync ranked: fetch league-v4 entries and store RankSnapshot.
 * - Sync matches: fetch match ids → match details, store Match + MatchParticipant for our tracked puuids.
 */

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getAccountByPuuid, getAccountByRiotId } from "./account";
import { RiotApiError } from "./client";
import { getLeagueEntriesByPuuid } from "./league";
import { getMatchIdsByPuuid, getMatchById } from "./match";
import { getSummonerByPuuid } from "./summoner";
import { matchPlayerRows, matchTeamRows } from "./match-roster";
import { getRoutingRegion, isValidPlatform } from "./regions";
import { snapshotMeaningfullyChanged } from "@/lib/lp-history";
import { persistRankEventsForNewSnapshot } from "@/lib/rank-events";
import {
  fetchAllPages,
  oldestFirst,
  storedMatchIsComplete,
  syncStartTimeSeconds,
} from "./sync-helpers";
import { extendedParticipantFields } from "@/lib/last-hope/extended";
import { enrichNewMatchForLastHope } from "@/lib/last-hope/enrich";
import { LAST_HOPE_PLAYER_ID } from "@/lib/last-hope/config";
import type {
  RiotAccountDto,
  SummonerDto,
  LeagueEntryDto,
  MatchDto,
  ParticipantDto,
  AddPlayerInput,
} from "@/types/riot";
import { FLEX_QUEUE_ID, isRankedQueueId, RANKED_QUEUE_IDS, SOLO_QUEUE_ID } from "@/lib/league";

/**
 * High-level Riot API helpers for server-side use.
 * These are thin wrappers over the per-endpoint modules.
 */

export async function apiGetAccountByRiotId(params: {
  gameName: string;
  tagLine: string;
  platform: string;
}): Promise<RiotAccountDto> {
  const routingRegion = getRoutingRegion(params.platform);
  return getAccountByRiotId(routingRegion, params.gameName, params.tagLine);
}

export async function apiGetSummonerByPuuid(platform: string, puuid: string): Promise<SummonerDto> {
  return getSummonerByPuuid(platform, puuid);
}

export async function apiGetLeagueEntriesByPuuid(
  platform: string,
  puuid: string
): Promise<LeagueEntryDto[]> {
  return getLeagueEntriesByPuuid(platform, puuid);
}

export async function apiGetRecentMatchIdsByPuuid(
  platform: string,
  puuid: string,
  options?: { start?: number; count?: number; queue?: number; startTime?: number; endTime?: number }
): Promise<string[]> {
  const routingRegion = getRoutingRegion(platform);
  return getMatchIdsByPuuid(routingRegion, puuid, options);
}

export async function apiGetMatchById(platform: string, matchId: string): Promise<MatchDto> {
  const routingRegion = getRoutingRegion(platform);
  return getMatchById(routingRegion, matchId);
}

// ---------------------------------------------------------------------------
// Legacy higher-level helpers used by app/actions/players.ts
// These wrap Prisma writes around the Riot API helpers.
// ---------------------------------------------------------------------------

/**
 * Onboard a tracked player by Riot ID. Resolves account (puuid) and summoner, then creates DB record.
 */
export async function onboardTrackedPlayer(
  input: AddPlayerInput
): Promise<{ id: string; puuid: string }> {
  const { gameName, tagLine, region } = input;
  const platform = region.toLowerCase();
  if (!isValidPlatform(platform)) {
    throw new Error(`Invalid region: ${region}`);
  }
  const routingRegion = getRoutingRegion(platform);

  const account = await getAccountByRiotId(routingRegion, gameName, tagLine);
  const puuid = account.puuid;

  const existing = await prisma.trackedPlayer.findUnique({ where: { puuid } });
  if (existing) {
    return { id: existing.id, puuid: existing.puuid };
  }

  const summoner = await getSummonerByPuuid(platform, puuid);

  const player = await prisma.trackedPlayer.create({
    data: {
      puuid: account.puuid,
      accountId: summoner.accountId,
      summonerId: summoner.id,
      gameName: account.gameName,
      tagLine: account.tagLine,
      region: platform,
      routingRegion,
    },
  });
  return { id: player.id, puuid: player.puuid };
}

/**
 * Sync ranked data for a tracked player: fetch league entries (by-puuid) and store new snapshots
 * only when something meaningful changed (tier, rank, LP, wins, losses). Ignores unchanged syncs.
 */
export async function syncRankedForPlayer(trackedPlayerId: string): Promise<void> {
  const player = await prisma.trackedPlayer.findUnique({
    where: { id: trackedPlayerId },
  });

  if (!player) throw new Error("Tracked player not found");

  const entries = await getLeagueEntriesByPuuid(player.region, player.puuid);

  for (const e of entries) {
    const latest = await prisma.rankSnapshot.findFirst({
      where: {
        trackedPlayerId: player.id,
        queueType: e.queueType,
      },
      orderBy: { createdAt: "desc" },
    });

    const incoming = {
      tier: e.tier,
      rank: e.rank,
      leaguePoints: e.leaguePoints,
      wins: e.wins,
      losses: e.losses,
    };
    if (!snapshotMeaningfullyChanged(latest, incoming)) continue;

    const newSnapshot = await prisma.rankSnapshot.create({
      data: {
        trackedPlayerId: player.id,
        queueType: e.queueType,
        tier: e.tier,
        rank: e.rank,
        leaguePoints: e.leaguePoints,
        wins: e.wins,
        losses: e.losses,
      },
    });

    await persistRankEventsForNewSnapshot(
      player.id,
      e.queueType,
      latest,
      newSnapshot
    );
  }
}

function participantData(trackedPlayerId: string, p: ParticipantDto, match: MatchDto) {
  return {
    trackedPlayerId,
    ...extendedParticipantFields(p, match),
    championId: p.championId,
    championName: p.championName ?? undefined,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    win: p.win,
    teamPosition: p.teamPosition || undefined,
    lane: p.individualPosition || undefined,
    teamId: p.teamId,
    earlySurrender: p.gameEndedInEarlySurrender ?? false,
    cs: p.totalMinionsKilled + (p.neutralMinionsKilled ?? 0),
    gold: p.goldEarned,
    damageDealt: p.totalDamageDealtToChampions,
    visionScore: p.visionScore,
  };
}

/** The whole lobby, in place of whatever the stored match had. */
function replaceRoster(match: MatchDto) {
  return {
    players: { deleteMany: {}, create: matchPlayerRows(match) },
    teams: { deleteMany: {}, create: matchTeamRows(match) },
  };
}

/** Creates a match row, or returns null when a parallel sync (e.g. a duo partner's) just stored it. */
async function createUnlessStored(
  args: Prisma.MatchCreateArgs
): Promise<{ id: string } | null> {
  try {
    return await prisma.match.create(args);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

type SyncTarget = { id: string; puuid: string; routingRegion: string };

/** First sync of a new player only takes this many recent games per queue. */
const INITIAL_MATCHES_PER_QUEUE = 20;

/**
 * Lists the player's ranked games since `since` (all pages, oldest first) and returns the ones
 * whose details still need downloading. Only match id lists are requested from Riot here.
 */
export async function findPendingMatches(player: SyncTarget, since: Date | null) {
  const list = (filter: { queue: number } | { type: "ranked" }) =>
    since
      ? fetchAllPages((start, count) =>
          getMatchIdsByPuuid(player.routingRegion, player.puuid, {
            ...filter,
            start,
            count,
            startTime: syncStartTimeSeconds(since),
          })
        )
      : getMatchIdsByPuuid(player.routingRegion, player.puuid, {
          ...filter,
          count: INITIAL_MATCHES_PER_QUEUE,
        });

  // Sequential (not Promise.all) to avoid bursting the rate limit when syncing many players.
  const ids = [
    ...(await list({ queue: SOLO_QUEUE_ID })),
    ...(await list({ queue: FLEX_QUEUE_ID })),
  ];
  // Queue-filtered lists have occasionally come back empty for some accounts/regions;
  // only then ask again with Riot's broader "ranked" filter.
  if (ids.length === 0) ids.push(...(await list({ type: "ranked" })));
  const matchIds = oldestFirst(ids);

  const allTracked = await prisma.trackedPlayer.findMany({
    select: { id: true, puuid: true },
  });
  const puuidToId = new Map(allTracked.map((p) => [p.puuid, p.id]));

  const storedMatches = await prisma.match.findMany({
    where: { riotMatchId: { in: matchIds } },
    select: {
      id: true,
      riotMatchId: true,
      participantPuuids: true,
      participants: { select: { trackedPlayerId: true } },
    },
  });
  const storedByRiotId = new Map(storedMatches.map((m) => [m.riotMatchId, m]));

  const pending = matchIds.filter((matchId) => {
    const stored = storedByRiotId.get(matchId);
    return (
      !stored ||
      !storedMatchIsComplete(
        {
          participantPuuids: stored.participantPuuids,
          participantIds: stored.participants.map((p) => p.trackedPlayerId),
        },
        player.id,
        puuidToId
      )
    );
  });
  return { listed: matchIds.length, pending, storedByRiotId, puuidToId };
}

/**
 * Downloads ranked matches played since `since` and upserts Match + MatchParticipant for every
 * tracked player in them. Stops after `maxDownloads` (oldest games first) and then reports
 * `complete: false`, so the caller keeps its position and the next run continues.
 */
export async function syncMatchesForPlayer(
  player: SyncTarget,
  since: Date | null,
  maxDownloads: number
): Promise<{ matchesAdded: number; complete: boolean }> {
  const { pending, storedByRiotId, puuidToId } = await findPendingMatches(player, since);

  let matchesAdded = 0;
  for (const matchId of pending.slice(0, maxDownloads)) {
    const existing = storedByRiotId.get(matchId);
    let matchDto: MatchDto;
    try {
      matchDto = await getMatchById(player.routingRegion, matchId);
    } catch (e) {
      // Listed but gone at Riot: skip it, or it would block this player's sync forever.
      if (e instanceof RiotApiError && e.status === 404) {
        console.warn(`Match ${matchId} not found at Riot, skipping.`);
        continue;
      }
      throw e;
    }
    // Keep only ranked solo/flex games in DB for this sync path.
    if (!isRankedQueueId(matchDto.info.queueId)) {
      continue;
    }

    const trackedParticipants = matchDto.info.participants
      .map((p) => ({ p, trackedPlayerId: puuidToId.get(p.puuid) }))
      .filter(
        (x): x is { p: ParticipantDto; trackedPlayerId: string } =>
          typeof x.trackedPlayerId === "string"
      );
    if (trackedParticipants.length === 0) continue;

    const matchFields = {
      gameVersion: matchDto.info.gameVersion,
      participantPuuids: matchDto.info.participants.map((p) => p.puuid),
    };

    if (!existing) {
      const created = await createUnlessStored({
        data: {
          riotMatchId: matchDto.metadata.matchId,
          gameStartAt: new Date(matchDto.info.gameStartTimestamp),
          queueId: matchDto.info.queueId,
          gameDuration: matchDto.info.gameDuration,
          ...matchFields,
          participants: {
            create: trackedParticipants.map(({ trackedPlayerId, p }) =>
              participantData(trackedPlayerId, p, matchDto)
            ),
          },
          players: { create: matchPlayerRows(matchDto) },
          teams: { create: matchTeamRows(matchDto) },
        },
      });
      if (!created) continue;
      matchesAdded++;
      if (trackedParticipants.some((x) => x.trackedPlayerId === LAST_HOPE_PLAYER_ID)) {
        await enrichNewMatchForLastHope(player.routingRegion, matchDto, created.id);
      }
      continue;
    }

    // Match already exists: backfill missing tracked participants and the newer match fields.
    const existingIds = new Set(existing.participants.map((p) => p.trackedPlayerId));
    const missing = trackedParticipants.filter(
      ({ trackedPlayerId }) => !existingIds.has(trackedPlayerId)
    );

    await prisma.match.update({
      where: { id: existing.id },
      data: {
        ...matchFields,
        ...replaceRoster(matchDto),
        ...(missing.length > 0
          ? {
              participants: {
                create: missing.map(({ trackedPlayerId, p }) =>
                  participantData(trackedPlayerId, p, matchDto)
                ),
              },
            }
          : {}),
      },
    });
  }
  return { matchesAdded, complete: pending.length <= maxDownloads };
}

// ---- Filling in older games ----

const WITHOUT_DETAILS = {
  queueId: { in: [...RANKED_QUEUE_IDS] },
  // Without a tracked player there is nobody to fill in, and no region to ask.
  participants: { some: {} },
  OR: [{ players: { none: {} } }, { participants: { some: { extendedStats: false } } }],
} satisfies Prisma.MatchWhereInput;

/** Stored ranked games without the full lobby, or with a player without the extended stats. Newest first. */
export async function findMatchesWithoutDetails() {
  return prisma.match.findMany({
    where: WITHOUT_DETAILS,
    orderBy: { gameStartAt: "desc" },
    select: {
      id: true,
      riotMatchId: true,
      gameStartAt: true,
      _count: { select: { players: true } },
      participants: {
        select: { id: true, extendedStats: true, trackedPlayer: { select: { puuid: true, routingRegion: true } } },
      },
    },
  });
}

export type MatchWithoutDetails = Awaited<ReturnType<typeof findMatchesWithoutDetails>>[number];

/**
 * Downloads a stored game again and fills in only what it lacks: the lobby (MatchPlayer,
 * MatchTeam) and the extended stats of its tracked players. Everything already saved stays as
 * it is. "gone" when Riot no longer has the game.
 */
export async function fillMatchDetails(
  stored: MatchWithoutDetails
): Promise<"gone" | { playersFilled: number; playersNotFound: number }> {
  let match: MatchDto;
  try {
    match = await getMatchById(stored.participants[0].trackedPlayer.routingRegion, stored.riotMatchId);
  } catch (e) {
    if (e instanceof RiotApiError && e.status === 404) return "gone";
    throw e;
  }

  const lacking = stored.participants.filter((p) => !p.extendedStats);
  const updates = lacking.flatMap(({ id, trackedPlayer }) => {
    const p = match.info.participants.find((x) => x.puuid === trackedPlayer.puuid);
    return p ? [{ where: { id }, data: extendedParticipantFields(p, match) }] : [];
  });
  const data: Prisma.MatchUpdateInput = {
    ...(stored._count.players === 0 && replaceRoster(match)),
    ...(updates.length > 0 && { participants: { update: updates } }),
  };
  // One update, so a game is filled in completely or not at all.
  if (Object.keys(data).length > 0) await prisma.match.update({ where: { id: stored.id }, data });
  return { playersFilled: updates.length, playersNotFound: lacking.length - updates.length };
}

/**
 * Stores a changed Riot ID (name or tag). Never throws: a failed lookup, or an account Riot can't
 * find, keeps the name we have and must not stop ranks and matches from syncing.
 */
async function refreshRiotId(player: {
  id: string;
  puuid: string;
  routingRegion: string;
  gameName: string;
  tagLine: string;
}): Promise<void> {
  try {
    const { gameName, tagLine } = await getAccountByPuuid(player.routingRegion, player.puuid);
    if (!gameName || !tagLine) return;
    if (gameName === player.gameName && tagLine === player.tagLine) return;
    await prisma.trackedPlayer.update({ where: { id: player.id }, data: { gameName, tagLine } });
  } catch (e) {
    console.warn(`Could not check the Riot ID of ${player.gameName}#${player.tagLine}`, e);
  }
}

export type SyncPlayerOptions = {
  /** Match details to download at most in this run (default 40). The next run continues. */
  maxDownloads?: number;
};

/**
 * Full sync for a tracked player: Riot ID, ranked + matches since the last completed sync.
 * `lastSyncedAt` is the sync position: it only moves (to this run's start) once every listed game
 * is stored. Don't derive it from stored games: a teammate's sync also stores this player's games,
 * which would skip everything older that isn't stored yet.
 */
export async function syncPlayer(
  trackedPlayerId: string,
  opts?: SyncPlayerOptions
): Promise<{ matchesAdded: number; complete: boolean }> {
  const startedAt = new Date();
  const player = await prisma.trackedPlayer.findUnique({ where: { id: trackedPlayerId } });
  if (!player) throw new Error("Tracked player not found");

  await refreshRiotId(player);
  await syncRankedForPlayer(trackedPlayerId);
  const result = await syncMatchesForPlayer(player, player.lastSyncedAt, opts?.maxDownloads ?? 40);
  if (result.complete) {
    await prisma.trackedPlayer.update({
      where: { id: trackedPlayerId },
      data: { lastSyncedAt: startedAt },
    });
  }
  return result;
}

// Re-export low-level pieces for advanced callers.
export {
  getAccountByRiotId,
  getSummonerByPuuid,
  getLeagueEntriesByPuuid,
  getMatchIdsByPuuid,
  getMatchById,
};
export { getRoutingRegion, isValidPlatform, PLATFORM_TO_ROUTING } from "./regions";
