/**
 * Leaderboard and player stats from DB. Used by dashboard and player pages.
 * Extension: add date range filtering for LP gain/loss over timeframe.
 */

import type { MatchPlayer, MatchTeam, RankSnapshot } from "@prisma/client";
import { prisma } from "@/lib/db";

export const SOLO_QUEUE = "RANKED_SOLO_5x5";
export const FLEX_QUEUE = "RANKED_FLEX_SR";
export type RankedQueueType = typeof SOLO_QUEUE | typeof FLEX_QUEUE;
export const RANKED_QUEUE_ID_BY_TYPE: Record<RankedQueueType, number> = {
  [SOLO_QUEUE]: 420,
  [FLEX_QUEUE]: 440,
};
export const QUEUE_LABEL_BY_TYPE: Record<RankedQueueType, string> = {
  [SOLO_QUEUE]: "Solo / Duo",
  [FLEX_QUEUE]: "Flex 5v5",
};
export const QUEUE_OPTIONS = [
  { value: SOLO_QUEUE, label: "Solo / Duo" },
  { value: FLEX_QUEUE, label: "Flex 5v5" },
] as const;

import { ESTIMATED_LP_LOSS, ESTIMATED_LP_WIN } from "@/lib/leaderboard-constants";

export { ESTIMATED_LP_LOSS, ESTIMATED_LP_WIN };

export function estimatedLpForMatch(win: boolean): number {
  return win ? ESTIMATED_LP_WIN : ESTIMATED_LP_LOSS;
}

// Tier order for sorting (lowest = worst)
const TIER_ORDER: Record<string, number> = {
  IRON: 0,
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
  PLATINUM: 4,
  EMERALD: 5,
  DIAMOND: 6,
  MASTER: 7,
  GRANDMASTER: 8,
  CHALLENGER: 9,
};

const RANK_ORDER: Record<string, number> = {
  IV: 0,
  III: 1,
  II: 2,
  I: 3,
  "": 4, // Master+
};

function tierRankSortKey(tier: string, rank: string, lp: number): number {
  const t = TIER_ORDER[tier] ?? -1;
  const r = RANK_ORDER[rank] ?? -1;
  return t * 10000 + r * 1000 + lp;
}

export interface LeaderboardEntry {
  id: string;
  gameName: string;
  tagLine: string;
  region: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  winrate: number | null;
  snapshotAt: Date;
}

export type LeaderboardFilters = {
  region?: string;
  queue?: string;
};

/**
 * Get current leaderboard: latest snapshot per player for the given queue, optional region filter, ordered by rank then LP.
 */
export async function getLeaderboard(
  filters: LeaderboardFilters = {}
): Promise<LeaderboardEntry[]> {
  const queue = filters.queue ?? SOLO_QUEUE;
  const players = await prisma.trackedPlayer.findMany({
    where: filters.region ? { region: filters.region } : undefined,
    include: {
      rankSnapshots: {
        where: { queueType: queue },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  const entries: LeaderboardEntry[] = [];
  for (const p of players) {
    const snap = p.rankSnapshots[0];
    if (!snap) continue;
    const total = snap.wins + snap.losses;
    entries.push({
      id: p.id,
      gameName: p.gameName,
      tagLine: p.tagLine,
      region: p.region,
      tier: snap.tier,
      rank: snap.rank,
      leaguePoints: snap.leaguePoints,
      wins: snap.wins,
      losses: snap.losses,
      winrate: total > 0 ? (snap.wins / total) * 100 : null,
      snapshotAt: snap.createdAt,
    });
  }

  entries.sort(
    (a, b) =>
      tierRankSortKey(b.tier, b.rank, b.leaguePoints) -
      tierRankSortKey(a.tier, a.rank, a.leaguePoints)
  );
  return entries;
}

/**
 * Each player's last snapshot before `before` in one queue, i.e. the rank they held at that moment.
 * Baseline for windowed LP. Values are arrays (one item) so callers can spread them.
 */
export async function getLastSnapshotsBefore(
  queueType: string,
  before: Date
): Promise<Map<string, RankSnapshot[]>> {
  const latest = await prisma.rankSnapshot.groupBy({
    by: ["trackedPlayerId"],
    where: { queueType, createdAt: { lt: before } },
    _max: { createdAt: true },
  });
  if (latest.length === 0) return new Map();
  const rows = await prisma.rankSnapshot.findMany({
    where: {
      queueType,
      OR: latest.map((l) => ({ trackedPlayerId: l.trackedPlayerId, createdAt: l._max.createdAt! })),
    },
  });
  return new Map(rows.map((r) => [r.trackedPlayerId, [r]]));
}

/** Get distinct regions from tracked players (for filter dropdowns). */
export async function getLeaderboardRegions(): Promise<string[]> {
  const rows = await prisma.trackedPlayer.findMany({
    select: { region: true },
    distinct: ["region"],
    orderBy: { region: "asc" },
  });
  return rows.map((r) => r.region);
}

/** One item in the recent-games feed (dashboard). */
export interface RecentMatchFeedItem {
  trackedPlayerId: string;
  gameName: string;
  tagLine: string;
  win: boolean;
  queueId: number;
  championId: number;
  championName: string | null;
  kills: number;
  deaths: number;
  assists: number;
  gameStartAt: Date;
  gameDuration: number;
  matchDbId: string;
}


/** Recent wins/losses across all tracked players for dashboard live feed. */
export async function getRecentMatchFeed(
  limit: number = 20
): Promise<RecentMatchFeedItem[]> {
  const participants = await prisma.matchParticipant.findMany({
    take: limit,
    orderBy: { match: { gameStartAt: "desc" } },
    include: {
      match: { select: { id: true, gameStartAt: true, gameDuration: true, queueId: true } },
      trackedPlayer: { select: { id: true, gameName: true, tagLine: true } },
    },
  });
  return participants.map((p) => ({
    trackedPlayerId: p.trackedPlayer.id,
    gameName: p.trackedPlayer.gameName,
    tagLine: p.trackedPlayer.tagLine,
    win: p.win,
    queueId: p.match.queueId,
    championId: p.championId,
    championName: p.championName,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    gameStartAt: p.match.gameStartAt,
    gameDuration: p.match.gameDuration,
    matchDbId: p.match.id,
  }));
}

/** W / L / R(emake) */
export type GameResult = "W" | "L" | "R";

/**
 * Last `take` results per tracked player in one ranked queue, newest first.
 * Used for the form strip and win/loss streak highlights.
 */
export async function getRecentFormByPlayer(
  queueType: string = SOLO_QUEUE,
  take: number = 10
): Promise<Map<string, GameResult[]>> {
  const queueId = queueType === FLEX_QUEUE ? 440 : 420;
  const players = await prisma.trackedPlayer.findMany({
    select: {
      id: true,
      matchParticipants: {
        where: { match: { queueId } },
        orderBy: { match: { gameStartAt: "desc" } },
        take,
        select: { win: true, earlySurrender: true, match: { select: { gameDuration: true } } },
      },
    },
  });
  return new Map(
    players.map((p) => [
      p.id,
      p.matchParticipants.map((m): GameResult =>
        m.earlySurrender || m.match.gameDuration < 210 ? "R" : m.win ? "W" : "L"
      ),
    ])
  );
}

/** Current streak from newest game, ignoring remakes: { kind: "W", count: 4 }. */
export function currentStreak(results: GameResult[]): { kind: "W" | "L"; count: number } | null {
  const played = results.filter((r) => r !== "R");
  if (played.length === 0) return null;
  const kind = played[0] as "W" | "L";
  let count = 0;
  for (const r of played) {
    if (r !== kind) break;
    count++;
  }
  return { kind, count };
}

export interface MatchDetailParticipant {
  id: string;
  gameName: string;
  tagLine: string;
  championId: number;
  championName: string | null;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  cs: number;
  gold: number;
  damageDealt: number;
  visionScore: number;
  teamPosition: string | null;
  opponentChampionId: number | null;
  opponentChampionName: string | null;
}

export interface MatchDetail {
  id: string;
  riotMatchId: string;
  gameStartAt: Date;
  gameDuration: number;
  queueId: number;
  participants: MatchDetailParticipant[];
  /** All 10 players and both teams; empty on matches synced before they were saved. */
  players: Omit<MatchPlayer, "matchId">[];
  teams: Omit<MatchTeam, "matchId">[];
}

/** Get one match by our DB id (cuid) with all tracked participants. */
export async function getMatchDetail(matchId: string): Promise<MatchDetail | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      participants: {
        include: { trackedPlayer: true },
      },
      players: true,
      teams: true,
    },
  });
  if (!match) return null;
  return {
    id: match.id,
    riotMatchId: match.riotMatchId,
    gameStartAt: match.gameStartAt,
    gameDuration: match.gameDuration,
    queueId: match.queueId,
    participants: match.participants.map((p) => ({
      id: p.trackedPlayer.id,
      gameName: p.trackedPlayer.gameName,
      tagLine: p.trackedPlayer.tagLine,
      championId: p.championId,
      championName: p.championName,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      win: p.win,
      cs: p.cs,
      gold: p.gold,
      damageDealt: p.damageDealt,
      visionScore: p.visionScore,
      teamPosition: p.teamPosition,
      opponentChampionId: p.opponentChampionId,
      opponentChampionName: p.opponentChampionName,
    })),
    players: match.players,
    teams: match.teams,
  };
}

import type { DerivedPlayerStats } from "@/lib/derived-stats";
import { computeDerivedPlayerStats, daysAgo } from "@/lib/derived-stats";
import {
  buildLpHistory,
  lpChangeForMatch,
  deriveSnapshotDeltas,
  associateMatchesWithDeltas,
  getLpGainedLast7d,
  getLpGainedLast30d,
  getBiggestClimb,
  getBiggestDrop,
  type LpHistoryEntry,
} from "@/lib/lp-history";
import { computeChampionTrust, type ChampionTrustResult } from "@/lib/champion-trust";

/** Player fun/social stats; computed by derived-stats layer from existing DB data. */
export type PlayerFunStats = DerivedPlayerStats;

/** Re-export for profile/charts. */
export type { LpHistoryEntry };

export interface PlayerDetail {
  id: string;
  gameName: string;
  tagLine: string;
  region: string;
  routingRegion: string;
  puuid: string;
  funStats: PlayerFunStats;
  currentRank: {
    queueType: string;
    tier: string;
    rank: string;
    leaguePoints: number;
    wins: number;
    losses: number;
    winrate: number | null;
    snapshotAt: Date;
  } | null;
  currentRanks: {
    soloDuo: {
      queueType: string;
      tier: string;
      rank: string;
      leaguePoints: number;
      wins: number;
      losses: number;
      winrate: number | null;
      snapshotAt: Date;
    } | null;
    flex: {
      queueType: string;
      tier: string;
      rank: string;
      leaguePoints: number;
      wins: number;
      losses: number;
      winrate: number | null;
      snapshotAt: Date;
    } | null;
  };
  recentSnapshots: Array<{
    queueType: string;
    tier: string;
    rank: string;
    leaguePoints: number;
    wins: number;
    losses: number;
    createdAt: Date;
  }>;
  recentMatches: Array<{
    id: string;
    matchDbId: string;
    matchId: string;
    queueId: number;
    championId: number;
    championName: string | null;
    teamPosition: string | null;
    /** Riot remake flag (older rows: false; use gameDuration too). */
    earlySurrender: boolean;
    kills: number;
    deaths: number;
    assists: number;
    win: boolean;
    cs: number;
    gold: number;
    damageDealt: number;
    visionScore: number;
    gameStartAt: Date;
    gameDuration: number;
    /** LP change from snapshot-after minus snapshot-before (null if we can't bracket this match). */
    lpChange: number | null;
  }>;
  /** LP history with deltas and match attribution for charts/feed. Solo queue by default. */
  lpHistory: LpHistoryEntry[];
  /** Per-champion trust labels (TRUSTED, COINFLIP, DO_NOT_ALLOW, FAKE_COMFORT_PICK). */
  championTrust: ChampionTrustResult[];
}

/** LP-derived stats for leaderboards (7d/30d gain, biggest climb/drop). Uses only DB data. */
export interface LpDerivedStats {
  lpGained7d: number;
  lpGained30d: number;
  biggestClimb: number;
  biggestDrop: number;
}

/**
 * Returns LP history for a tracked player (snapshots + deltas + match attribution).
 * Use for LP charts and recent LP change feed.
 */
export async function getLpHistoryForPlayer(
  trackedPlayerId: string,
  queueType: string = SOLO_QUEUE
): Promise<LpHistoryEntry[]> {
  const [snapshots, matchParticipants] = await Promise.all([
    prisma.rankSnapshot.findMany({
      where: { trackedPlayerId, queueType },
      orderBy: { createdAt: "asc" },
    }),
    prisma.matchParticipant.findMany({
      where: { trackedPlayerId },
      include: { match: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const matches = matchParticipants.map((mp) => ({
    gameStartAt: mp.match.gameStartAt,
    queueId: mp.match.queueId,
  }));
  return buildLpHistory(snapshots, matches, queueType);
}

/**
 * Returns LP-derived stats for leaderboard/profile (7d/30d gain, biggest climb/drop).
 * Uses only stored snapshots and matches; no Riot API.
 */
export async function getLpDerivedStatsForPlayer(
  trackedPlayerId: string,
  queueType: string = SOLO_QUEUE,
  now: Date = new Date()
): Promise<LpDerivedStats> {
  const [snapshots, matchParticipants] = await Promise.all([
    prisma.rankSnapshot.findMany({
      where: { trackedPlayerId, queueType },
      orderBy: { createdAt: "asc" },
    }),
    prisma.matchParticipant.findMany({
      where: { trackedPlayerId },
      include: { match: true },
    }),
  ]);
  const matches = matchParticipants.map((mp) => ({
    gameStartAt: mp.match.gameStartAt,
    queueId: mp.match.queueId,
  }));
  const deltas = deriveSnapshotDeltas(snapshots, queueType);
  associateMatchesWithDeltas(deltas, matches);
  return {
    lpGained7d: getLpGainedLast7d(deltas, now),
    lpGained30d: getLpGainedLast30d(deltas, now),
    biggestClimb: getBiggestClimb(deltas, now),
    biggestDrop: getBiggestDrop(deltas, now),
  };
}

export async function getPlayerDetail(trackedPlayerId: string): Promise<PlayerDetail | null> {
  const since30d = daysAgo(30);
  const [player, soloSnaps30d, soloBaseline, soloSnap, flexSnap] = await Promise.all([
    prisma.trackedPlayer.findUnique({
      where: { id: trackedPlayerId },
      include: {
        rankSnapshots: {
          orderBy: { createdAt: "desc" },
          take: 60,
        },
        matchParticipants: {
          include: { match: true },
          orderBy: { match: { gameStartAt: "desc" } },
          take: 40,
        },
      },
    }),
    // The 60 snapshots above span both queues and may not reach back 30 days.
    prisma.rankSnapshot.findMany({
      where: { trackedPlayerId, queueType: SOLO_QUEUE, createdAt: { gte: since30d } },
    }),
    prisma.rankSnapshot.findFirst({
      where: { trackedPlayerId, queueType: SOLO_QUEUE, createdAt: { lt: since30d } },
      orderBy: { createdAt: "desc" },
    }),
    ...[SOLO_QUEUE, FLEX_QUEUE].map((queueType) =>
      prisma.rankSnapshot.findFirst({
        where: { trackedPlayerId, queueType },
        orderBy: { createdAt: "desc" },
      })
    ),
  ]);
  if (!player) return null;

  function toCurrentRank(
    snap:
      | {
          queueType: string;
          tier: string;
          rank: string;
          leaguePoints: number;
          wins: number;
          losses: number;
          createdAt: Date;
        }
      | null
      | undefined
  ):
    | {
        queueType: string;
        tier: string;
        rank: string;
        leaguePoints: number;
        wins: number;
        losses: number;
        winrate: number | null;
        snapshotAt: Date;
      }
    | null {
    if (!snap) return null;
    const total = snap.wins + snap.losses;
    return {
      queueType: snap.queueType,
      tier: snap.tier,
      rank: snap.rank,
      leaguePoints: snap.leaguePoints,
      wins: snap.wins,
      losses: snap.losses,
      winrate: total > 0 ? (snap.wins / total) * 100 : null,
      snapshotAt: snap.createdAt,
    };
  }

  const soloCurrentRank = toCurrentRank(soloSnap);
  const flexCurrentRank = toCurrentRank(flexSnap);

  const funStats = computeDerivedPlayerStats(
    {
      rankSnapshots: [...(soloBaseline ? [soloBaseline] : []), ...soloSnaps30d].map((s) => ({
        queueType: s.queueType,
        tier: s.tier,
        rank: s.rank,
        leaguePoints: s.leaguePoints,
        wins: s.wins,
        losses: s.losses,
        createdAt: s.createdAt,
      })),
      matches: player.matchParticipants.map((m) => ({
        win: m.win,
        championName: m.championName,
        kills: m.kills,
        deaths: m.deaths,
        assists: m.assists,
        gameStartAt: m.match.gameStartAt,
        gameDuration: m.match.gameDuration,
      })),
    },
    { queueType: SOLO_QUEUE }
  );

  const lpHistory = buildLpHistory(
    player.rankSnapshots,
    player.matchParticipants.map((mp) => ({
      gameStartAt: mp.match.gameStartAt,
      queueId: mp.match.queueId,
    })),
    SOLO_QUEUE
  );

  const matchInputs = player.matchParticipants.map((m) => ({
    win: m.win,
    championName: m.championName,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    gameStartAt: m.match.gameStartAt,
    gameDuration: m.match.gameDuration,
  }));
  const championTrust = computeChampionTrust(matchInputs);

  return {
    id: player.id,
    gameName: player.gameName,
    tagLine: player.tagLine,
    region: player.region,
    routingRegion: player.routingRegion,
    puuid: player.puuid,
    funStats,
    currentRank: soloCurrentRank,
    currentRanks: {
      soloDuo: soloCurrentRank,
      flex: flexCurrentRank,
    },
    recentSnapshots: player.rankSnapshots.map((s) => ({
      queueType: s.queueType,
      tier: s.tier,
      rank: s.rank,
      leaguePoints: s.leaguePoints,
      wins: s.wins,
      losses: s.losses,
      createdAt: s.createdAt,
    })),
    recentMatches: player.matchParticipants.map((mp) => ({
      id: mp.id,
      matchDbId: mp.match.id,
      matchId: mp.match.riotMatchId,
      queueId: mp.match.queueId,
      championId: mp.championId,
      championName: mp.championName,
      teamPosition: mp.teamPosition,
      earlySurrender: mp.earlySurrender,
      kills: mp.kills,
      deaths: mp.deaths,
      assists: mp.assists,
      win: mp.win,
      cs: mp.cs,
      gold: mp.gold,
      damageDealt: mp.damageDealt,
      visionScore: mp.visionScore,
      gameStartAt: mp.match.gameStartAt,
      gameDuration: mp.match.gameDuration,
      lpChange: lpChangeForMatch(mp.match, player.rankSnapshots),
    })),
    lpHistory,
    championTrust,
  };
}
