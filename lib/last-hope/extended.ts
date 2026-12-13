/**
 * Maps the extra fields we keep from a match-v5 participant. Pure; no Prisma or Riot calls.
 */
import type { MatchDto, ParticipantDto } from "@/types/riot";

export interface ExtendedParticipantFields {
  damageShare: number | null;
  killParticipation: number | null;
  goldPerMin: number | null;
  damagePerMin: number | null;
  laneCsAt10: number | null;
  soloKills: number | null;
  timeSpentDead: number | null;
  buildingDamage: number | null;
  damageTaken: number | null;
  controlWards: number | null;
  items: number[];
  keystoneId: number | null;
  summonerSpells: number[];
  opponentChampionId: number | null;
  opponentChampionName: string | null;
  enemySupportChampionName: string | null;
  allySupportChampionName: string | null;
  extendedStats: true;
}

const num = (v: number | undefined | null): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const int = (v: number | undefined | null): number | null => {
  const n = num(v);
  return n == null ? null : Math.round(n);
};

/** Same-position player on the enemy team, if Riot assigned positions. */
export function findLaneOpponent(p: ParticipantDto, all: ParticipantDto[]): ParticipantDto | null {
  if (!p.teamPosition) return null;
  return all.find((o) => o.teamId !== p.teamId && o.teamPosition === p.teamPosition) ?? null;
}

export function extendedParticipantFields(p: ParticipantDto, match: MatchDto): ExtendedParticipantFields {
  const all = match.info.participants;
  const opp = findLaneOpponent(p, all);
  const enemySupport = all.find((o) => o.teamId !== p.teamId && o.teamPosition === "UTILITY");
  const allySupport = all.find((o) => o.teamId === p.teamId && o.teamPosition === "UTILITY" && o.puuid !== p.puuid);
  const c = p.challenges ?? {};
  const items = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6]
    .map((i) => i ?? 0)
    .filter((i) => i > 0);
  const keystone = p.perks?.styles?.find((s) => s.description === "primaryStyle") ?? p.perks?.styles?.[0];

  return {
    damageShare: num(c.teamDamagePercentage),
    killParticipation: num(c.killParticipation),
    goldPerMin: num(c.goldPerMinute),
    damagePerMin: num(c.damagePerMinute),
    laneCsAt10: int(c.laneMinionsFirst10Minutes),
    soloKills: int(c.soloKills),
    timeSpentDead: int(p.totalTimeSpentDead),
    buildingDamage: int(p.damageDealtToBuildings),
    damageTaken: int(p.totalDamageTaken),
    controlWards: int(p.visionWardsBoughtInGame),
    items,
    keystoneId: keystone?.selections?.[0]?.perk ?? null,
    summonerSpells: [p.summoner1Id, p.summoner2Id].filter((s): s is number => typeof s === "number" && s > 0),
    opponentChampionId: opp?.championId ?? null,
    opponentChampionName: opp?.championName ?? null,
    enemySupportChampionName: enemySupport?.championName ?? null,
    allySupportChampionName: allySupport?.championName ?? null,
    extendedStats: true,
  };
}
