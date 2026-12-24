/**
 * Server-only: fills Last Hope data (extended stats + timeline laning) for the Last Hope player.
 */
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getMatchById, getMatchTimeline } from "@/lib/riot/match";
import type { MatchDto } from "@/types/riot";
import { LAST_HOPE_PLAYER_ID } from "./config";
import { extendedParticipantFields } from "./extended";
import { getCompletedItemIds } from "./items";
import { computeLaningStats } from "./laning";

/** Fetches the timeline for one match and stores laning stats for the given participant row. */
export async function storeLaningForParticipant(
  routingRegion: string,
  match: MatchDto,
  participantId: string,
  puuid: string
): Promise<boolean> {
  const [timeline, completed] = await Promise.all([
    getMatchTimeline(routingRegion, match.metadata.matchId),
    getCompletedItemIds(),
  ]);
  const laning = computeLaningStats(timeline, match, puuid, completed);
  if (!laning) return false;
  const data = { ...laning, earlyDeaths: laning.earlyDeaths as unknown as Prisma.InputJsonValue };
  await prisma.laningStats.upsert({
    where: { participantId },
    create: { participantId, ...data },
    update: data,
  });
  return true;
}

/**
 * Called by the regular sync after a new match is stored. Never throws: a timeline failure must not
 * break the friends' sync.
 */
export async function enrichNewMatchForLastHope(routingRegion: string, match: MatchDto, matchRowId: string) {
  try {
    const player = await prisma.trackedPlayer.findUnique({
      where: { id: LAST_HOPE_PLAYER_ID },
      select: { puuid: true },
    });
    if (!player || !match.info.participants.some((p) => p.puuid === player.puuid)) return;
    const row = await prisma.matchParticipant.findUnique({
      where: { matchId_trackedPlayerId: { matchId: matchRowId, trackedPlayerId: LAST_HOPE_PLAYER_ID } },
      select: { id: true },
    });
    if (!row) return;
    await storeLaningForParticipant(routingRegion, match, row.id, player.puuid);
  } catch (e) {
    console.warn("[last-hope] timeline enrichment failed", e);
  }
}

export interface BackfillResult {
  processed: number;
  remaining: number;
  errors: number;
}

/**
 * Re-downloads up to `limit` of the Last Hope player's stored games that are missing extended
 * stats or laning data (newest first). Two Riot calls per game.
 */
export async function backfillLastHope(limit = 15): Promise<BackfillResult> {
  const player = await prisma.trackedPlayer.findUnique({ where: { id: LAST_HOPE_PLAYER_ID } });
  if (!player) throw new Error("Last Hope player not found. Set LAST_HOPE_PLAYER_ID.");

  const where: Prisma.MatchParticipantWhereInput = {
    trackedPlayerId: player.id,
    match: { gameDuration: { gte: 15 * 60 } },
    OR: [{ extendedStats: false }, { laning: null }],
  };
  const rows = await prisma.matchParticipant.findMany({
    where,
    orderBy: { match: { gameStartAt: "desc" } },
    take: limit,
    select: { id: true, extendedStats: true, match: { select: { riotMatchId: true } } },
  });

  let processed = 0;
  let errors = 0;
  for (const row of rows) {
    try {
      const match = await getMatchById(player.routingRegion, row.match.riotMatchId);
      const me = match.info.participants.find((p) => p.puuid === player.puuid);
      if (!me) {
        errors++;
        continue;
      }
      await prisma.matchParticipant.update({
        where: { id: row.id },
        data: extendedParticipantFields(me, match),
      });
      const stored = await storeLaningForParticipant(player.routingRegion, match, row.id, player.puuid);
      if (!stored) errors++;
      processed++;
    } catch (e) {
      console.warn("[last-hope] backfill failed for", row.match.riotMatchId, e);
      errors++;
    }
  }
  const remaining = await prisma.matchParticipant.count({ where });
  return { processed, remaining, errors };
}
