/**
 * Server-only loader for the Last Hope page.
 */
import { prisma } from "@/lib/db";
import { REMAKE_THRESHOLD_SECONDS } from "@/lib/derived-stats";
const RANKED_QUEUE_IDS = [420, 440] as const;
import { LAST_HOPE_PLAYER_ID, LAST_HOPE_TIME_ZONE, isGoalMetric, type GoalComparator, type GoalMetric } from "./config";
import type { LastHopeGame } from "./stats";

function localHour(d: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: LAST_HOPE_TIME_ZONE }).format(d);
  return Number.parseInt(h, 10) % 24;
}

export interface LastHopeGoalRow {
  id: string;
  metric: GoalMetric;
  comparator: GoalComparator;
  target: number;
}

export async function getLastHopeData(limit: number) {
  const player = await prisma.trackedPlayer.findUnique({
    where: { id: LAST_HOPE_PLAYER_ID },
    select: {
      id: true,
      gameName: true,
      tagLine: true,
      region: true,
      rankSnapshots: {
        where: { queueType: "RANKED_SOLO_5x5" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { tier: true, rank: true, leaguePoints: true, wins: true, losses: true },
      },
    },
  });
  if (!player) return null;

  const [rows, goalRows, missing] = await Promise.all([
    prisma.matchParticipant.findMany({
      where: {
        trackedPlayerId: player.id,
        earlySurrender: false,
        match: { gameDuration: { gte: REMAKE_THRESHOLD_SECONDS }, queueId: { in: [...RANKED_QUEUE_IDS] } },
      },
      orderBy: { match: { gameStartAt: "desc" } },
      take: limit,
      include: {
        match: { select: { id: true, riotMatchId: true, gameStartAt: true, gameDuration: true, queueId: true } },
        laning: true,
        review: { select: { tags: true, note: true } },
      },
    }),
    prisma.lastHopeGoal.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
    prisma.matchParticipant.count({
      where: {
        trackedPlayerId: player.id,
        match: { gameDuration: { gte: 15 * 60 } },
        OR: [{ extendedStats: false }, { laning: null }],
      },
    }),
  ]);

  const games: LastHopeGame[] = rows.map((r) => ({
    participantId: r.id,
    riotMatchId: r.match.riotMatchId,
    matchRowId: r.match.id,
    gameStartAt: r.match.gameStartAt,
    gameDuration: r.match.gameDuration,
    queueId: r.match.queueId,
    win: r.win,
    championId: r.championId,
    championName: r.championName ?? "Unknown",
    teamPosition: r.teamPosition,
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    cs: r.cs,
    visionScore: r.visionScore,
    damageShare: r.damageShare,
    killParticipation: r.killParticipation,
    timeSpentDead: r.timeSpentDead,
    laneCsAt10: r.laneCsAt10,
    controlWards: r.controlWards,
    soloKills: r.soloKills,
    opponentChampionId: r.opponentChampionId,
    opponentChampionName: r.opponentChampionName,
    enemySupportChampionName: r.enemySupportChampionName,
    allySupportChampionName: r.allySupportChampionName,
    laning: r.laning
      ? {
          csAt10: r.laning.csAt10,
          csAt15: r.laning.csAt15,
          csDiffAt15: r.laning.csDiffAt15,
          goldDiffAt15: r.laning.goldDiffAt15,
          xpDiffAt15: r.laning.xpDiffAt15,
          deathsBefore15: r.laning.deathsBefore15,
          firstItemAt: r.laning.firstItemAt,
        }
      : null,
    startHourLocal: localHour(r.match.gameStartAt),
    review: r.review,
  }));

  const goals: LastHopeGoalRow[] = goalRows
    .filter((g) => isGoalMetric(g.metric))
    .map((g) => ({
      id: g.id,
      metric: g.metric as GoalMetric,
      comparator: g.comparator === "lte" ? "lte" : "gte",
      target: g.target,
    }));

  return { player, solo: player.rankSnapshots[0] ?? null, games, goals, missingDetail: missing, loadedAt: Date.now() };
}
