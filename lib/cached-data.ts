/**
 * What the pages read, kept between syncs (see `lib/cache.ts`). Pages import from here; sync,
 * scripts and tests use the plain functions.
 */

import { getBeastestHolder as loadBeastestHolder } from "@/lib/beastest";
import { cached } from "@/lib/cache";
import { getChampionIdsByName as loadChampionIds } from "@/lib/champion-ids";
import { getGlobalChampionTrustLeaderboards as loadChampionTrust } from "@/lib/champion-trust-leaderboard";
import { prisma } from "@/lib/db";
import { getDuoStats as loadDuoStats } from "@/lib/duo-stats";
import { getGames as loadGames } from "@/lib/games";
import { getGreyScreen as loadGreyScreen, type GreyPeriod } from "@/lib/grey-screen";
import { getHallOfFame as loadHallOfFame } from "@/lib/hall-of-fame";
import { getHallOfShame as loadHallOfShame } from "@/lib/hall-of-shame";
import { withLadderChange as loadLadderChange } from "@/lib/ladder";
import {
  getLeaderboard as loadLeaderboard,
  getLeaderboardRegions as loadLeaderboardRegions,
  getMatchDetail as loadMatchDetail,
  getPlayerDetail as loadPlayerDetail,
  getRecentFormByPlayer as loadRecentForm,
  getRecentMatchFeed as loadMatchFeed,
} from "@/lib/leaderboard";
import type { RankedQueueType } from "@/lib/league";
import { getTrackedPlayers as loadTrackedPlayers } from "@/lib/players";
import {
  getRecentRankEvents as loadRankEvents,
  getRecentRankEventsForPlayer as loadRankEventsForPlayer,
} from "@/lib/rank-events";
import { getRankedWrappedBundle as loadRankedWrapped } from "@/lib/ranked-wrapped";
import { getWeeklyRecap as loadWeeklyRecap } from "@/lib/recap";
import { getRivals as loadRivals } from "@/lib/rivals";
import { getSessionRecap as loadSessionRecap } from "@/lib/session-recap";
import { getSyncWarning as loadSyncWarning } from "@/lib/sync/health";
import { getThrone as loadThrone } from "@/lib/throne";

export const getBeastestHolder = cached("beastest", loadBeastestHolder);
export const getGlobalChampionTrustLeaderboards = cached("champion-trust", loadChampionTrust);
export const getDuoStats = cached("duos", loadDuoStats);
export const getGames = cached("games", loadGames);
export const getHallOfFame = cached("hall-of-fame", loadHallOfFame);
export const getHallOfShame = cached("hall-of-shame", loadHallOfShame);
export const withLadderChange = cached("ladder-change", loadLadderChange);
export const getLeaderboard = cached("leaderboard", loadLeaderboard);
export const getLeaderboardRegions = cached("regions", loadLeaderboardRegions);
export const getMatchDetail = cached("match", loadMatchDetail);
export const getPlayerDetail = cached("player", loadPlayerDetail);
export const getRecentFormByPlayer = cached("recent-form", loadRecentForm);
export const getRecentMatchFeed = cached("match-feed", loadMatchFeed);
export const getTrackedPlayers = cached("players", loadTrackedPlayers);
export const getRecentRankEvents = cached("rank-events", loadRankEvents);
export const getRecentRankEventsForPlayer = cached("player-rank-events", loadRankEventsForPlayer);
export const getRankedWrappedBundle = cached("ranked-wrapped", loadRankedWrapped);
export const getWeeklyRecap = cached("weekly-recap", loadWeeklyRecap);
export const getRivals = cached("rivals", loadRivals);
export const getSessionRecap = cached("session-recap", loadSessionRecap);
export const getSyncWarning = cached("sync-warning", () => loadSyncWarning());
export const getThrone = cached("throne", (queue: string) => loadThrone(queue));
export const getGreyScreen = cached("grey-screen", (queue: RankedQueueType, period: GreyPeriod) =>
  loadGreyScreen(queue, period, new Date())
);

const championIds = cached("champion-ids", loadChampionIds);
/** Sorted into a list first: a Set or a generator would all look the same in the key. */
export const getChampionIdsByName = (names: Iterable<string>) => championIds([...new Set(names)].sort());

/** The "Synced" label and player count in the menu. */
export const getSyncSummary = cached("sync-summary", async () => {
  const [lastSync, players] = await Promise.all([
    prisma.syncLog.findFirst({ where: { ok: true }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
    prisma.trackedPlayer.count(),
  ]);
  return { lastSyncAt: lastSync?.startedAt ?? null, players };
});

export const getRecentSyncLogs = cached("sync-logs", () =>
  prisma.syncLog.findMany({ orderBy: { startedAt: "desc" }, take: 20 })
);
