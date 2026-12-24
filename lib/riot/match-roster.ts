/**
 * Maps a match-v5 payload to the rows for the whole lobby (MatchPlayer, MatchTeam).
 * Pure; no Prisma or Riot calls.
 */
import type { MatchDto } from "@/types/riot";

export function matchPlayerRows(match: MatchDto) {
  return match.info.participants.map((p) => ({
    teamId: p.teamId,
    championId: p.championId,
    championName: p.championName,
    teamPosition: p.teamPosition || null,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.totalMinionsKilled + (p.neutralMinionsKilled ?? 0),
    gold: p.goldEarned,
    damageDealt: p.totalDamageDealtToChampions,
    visionScore: p.visionScore,
  }));
}

export function matchTeamRows(match: MatchDto) {
  return (match.info.teams ?? []).map((t) => ({
    teamId: t.teamId,
    win: t.win,
    kills: t.objectives?.champion?.kills ?? 0,
    towers: t.objectives?.tower?.kills ?? 0,
    dragons: t.objectives?.dragon?.kills ?? 0,
    barons: t.objectives?.baron?.kills ?? 0,
  }));
}
