/**
 * Rival pages: two friends side by side. Everything but the last section is pure.
 * Friends have never been on opposite teams in a saved game, so this compares their own numbers
 * and never claims a duel. No combined score either: only who leads in how many stats.
 */

import { prisma } from "@/lib/db";
import {
  averageKda,
  computeChampionStats,
  lpChangeInWindow,
  snapshotLadderLp,
  snapshotsForWindow,
  winrateLastN,
  type MatchParticipantInput,
} from "@/lib/derived-stats";
import { closestRace } from "@/lib/ladder";
import { type LeaderboardEntry } from "@/lib/leaderboard";
import type { SnapshotLike } from "@/lib/lp-history";
import { lpDiff, prettyTier } from "@/lib/rank-utils";
import { isRemake, RANKED_QUEUE_ID_BY_TYPE, type RankedQueueType } from "@/lib/league";

/** Averages cover this many of the latest games, or all of them when fewer are saved. */
export const STAT_GAMES = 50;
/** Fewer games than this on either side and a stat is shown, but nobody leads it. */
export const MIN_STAT_GAMES = 10;
/** Games each on a champion, or games together, before it says anything. */
export const MIN_SMALL_SAMPLE = 5;
/** Fewer stats than this that can be judged, and the stats have no say in the verdict. */
export const MIN_JUDGED_STATS = 3;
export const LP_WINDOW_DAYS = 30;
/** Readings further apart than this are not joined by a solid line. */
export const LP_GAP_DAYS = 7;

const DAY_MS = 86_400_000;

export type Side = "a" | "b";

export interface RivalGame extends MatchParticipantInput {
  matchId: string;
  championId: number;
  teamPosition: string | null;
  cs: number;
  damageDealt: number;
  visionScore: number;
}

export interface Rival {
  id: string;
  gameName: string;
  tagLine: string;
  /** One queue, oldest first. */
  snapshots: SnapshotLike[];
  /** One queue, newest first, remakes left out. */
  games: RivalGame[];
}

/** Rank now in the queue; null when unranked there. */
export function currentRank(r: Rival): SnapshotLike | null {
  return r.snapshots.at(-1) ?? null;
}

// ---- Picking ----

export type Pick = { status: "none" } | { status: "unknown" } | { status: "ok"; id: string };

export interface RivalParams {
  a: Pick;
  b: Pick;
  same: boolean;
  flex: boolean;
}

type RawParam = string | string[] | undefined;

export function readRivalParams(raw: Record<string, RawParam>, knownIds: Set<string>): RivalParams {
  const first = (v: RawParam) => (Array.isArray(v) ? v[0] : v)?.trim();
  const pick = (v: RawParam): Pick => {
    const id = first(v);
    if (!id) return { status: "none" };
    return knownIds.has(id) ? { status: "ok", id } : { status: "unknown" };
  };
  const a = pick(raw.a);
  const b = pick(raw.b);
  return { a, b, same: a.status === "ok" && b.status === "ok" && a.id === b.id, flex: first(raw.queue) === "flex" };
}

/** The match-up to offer when nobody is picked. */
export function suggestedMatchup(entries: LeaderboardEntry[]) {
  return closestRace(entries.map((e) => ({ ...e, change: null, tierBefore: null })));
}

/** The players closest to `id` on the ladder, nearest first; empty when `id` is unranked. */
export function nearestRivals(entries: LeaderboardEntry[], id: string, take = 3): { entry: LeaderboardEntry; gap: number }[] {
  const me = entries.find((e) => e.id === id);
  if (!me) return [];
  return entries
    .filter((e) => e.id !== id)
    .map((entry) => ({ entry, gap: Math.abs(lpDiff(me, entry)) }))
    .sort((x, y) => x.gap - y.gap)
    .slice(0, take);
}

// ---- Stats side by side ----

export interface StatRow {
  key: string;
  label: string;
  a: string;
  b: string;
  /** null when it can't be judged: a number is missing, there are too few games, or the roles differ. */
  leader: Side | "level" | null;
}

export interface StatComparison {
  rows: StatRow[];
  /** Rows with a leader or a tie. */
  judged: number;
  leads: Record<Side, number>;
  roles: Record<Side, string | null>;
  /** Same main role, so CS, damage and vision are a fair fight. */
  sameRole: boolean;
}

const ROLE: Record<string, string> = { TOP: "Top", JUNGLE: "Jungle", MIDDLE: "Mid", BOTTOM: "Bot", UTILITY: "Support" };

/** The role played in at least half the games (and at least three); null when there isn't one. */
export function mainRole(positions: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const p of positions) if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!top || top[1] < Math.max(3, positions.length * 0.5)) return null;
  return ROLE[top[0]] ?? null;
}

function perMinute(games: RivalGame[], value: (g: RivalGame) => number): number | null {
  const seconds = games.reduce((n, g) => n + g.gameDuration, 0);
  return seconds > 0 ? games.reduce((n, g) => n + value(g), 0) / (seconds / 60) : null;
}

function lpChange(r: Rival, since: Date): number | null {
  const now = currentRank(r);
  if (!now) return null;
  // Snapshots are only saved when something changed: none in the window means the rank hasn't moved.
  if (now.createdAt < since) return 0;
  return lpChangeInWindow(r.snapshots, since);
}

function seasonWinrate(r: Rival): number | null {
  const now = currentRank(r);
  const games = now ? now.wins + now.losses : 0;
  return now && games > 0 ? (now.wins / games) * 100 : null;
}

export function compareStats(a: Rival, b: Rival, now: Date = new Date()): StatComparison {
  const recentA = a.games.slice(0, STAT_GAMES);
  const recentB = b.games.slice(0, STAT_GAMES);
  const roles = { a: mainRole(recentA.map((g) => g.teamPosition)), b: mainRole(recentB.map((g) => g.teamPosition)) };
  const sameRole = roles.a != null && roles.a === roles.b;
  const enough = Math.min(recentA.length, recentB.length) >= MIN_STAT_GAMES;
  const seasonGames = (r: Rival) => (currentRank(r)?.wins ?? 0) + (currentRank(r)?.losses ?? 0);
  const enoughSeason = Math.min(seasonGames(a), seasonGames(b)) >= MIN_STAT_GAMES;
  const since = new Date(now.getTime() - LP_WINDOW_DAYS * DAY_MS);

  const row = (
    key: string,
    label: string,
    of: (r: Rival, recent: RivalGame[]) => number | null,
    { digits = 0, unit = "", sign = false, fair = enough }: { digits?: number; unit?: string; sign?: boolean; fair?: boolean } = {}
  ): StatRow => {
    // Judged on the rounded numbers, so nobody leads with the same figure on screen.
    const round = (n: number | null) => (n == null ? null : Number(n.toFixed(digits)));
    const va = round(of(a, recentA));
    const vb = round(of(b, recentB));
    const show = (n: number | null) => {
      if (n == null) return "—";
      return `${n < 0 ? "−" : sign && n > 0 ? "+" : ""}${Math.abs(n).toFixed(digits)}${unit}`;
    };
    const leader = !fair || va == null || vb == null ? null : va === vb ? "level" : va > vb ? "a" : "b";
    return { key, label, a: show(va), b: show(vb), leader };
  };

  const rows = [
    row("lp", `LP in ${LP_WINDOW_DAYS} days`, (r) => lpChange(r, since), { sign: true, fair: true }),
    row("season", "Won this season", seasonWinrate, { digits: 1, unit: "%", fair: enoughSeason }),
    row("last10", "Won of last 10", (r) => winrateLastN(r.games, 10), { unit: "%" }),
    row("kda", "KDA", (_, g) => averageKda(g, STAT_GAMES), { digits: 2 }),
    row("cs", "CS a minute", (_, g) => perMinute(g, (x) => x.cs), { digits: 1, fair: enough && sameRole }),
    row("damage", "Damage a minute", (_, g) => perMinute(g, (x) => x.damageDealt), { fair: enough && sameRole }),
    row("vision", "Vision a minute", (_, g) => perMinute(g, (x) => x.visionScore), { digits: 1, fair: enough && sameRole }),
  ];
  const count = (side: Side) => rows.filter((r) => r.leader === side).length;
  return { rows, judged: rows.filter((r) => r.leader).length, leads: { a: count("a"), b: count("b") }, roles, sameRole };
}

// ---- Verdict ----

/** Rank decides who is ahead; the stats either back that up or argue with it. */
export function rivalVerdict(a: Rival, b: Rival, stats: StatComparison, flex: boolean): { title: string; sub: string } {
  const queue = flex ? "flex" : "solo";
  const rankA = currentRank(a);
  const rankB = currentRank(b);
  if (!rankA && !rankB) return { title: `Neither is ranked in ${queue}`, sub: "Nothing to settle until somebody finishes their placements." };
  if (!rankA || !rankB) {
    const [ranked, other] = rankA ? [a, b] : [b, a];
    return { title: `${ranked.gameName} wins by showing up`, sub: `${other.gameName} has no ${queue} rank, so there is no LP to compare.` };
  }

  const gap = lpDiff(rankB, rankA);
  const { leads, judged } = stats;
  const statSide: Side | null = judged < MIN_JUDGED_STATS || leads.a === leads.b ? null : leads.a > leads.b ? "a" : "b";
  const name = { a: a.gameName, b: b.gameName };
  const tooFew = judged < MIN_JUDGED_STATS;

  if (gap === 0) {
    if (statSide) return { title: `Level on LP, but ${name[statSide]} has better numbers`, sub: `${name[statSide]} leads in ${leads[statSide]} of ${judged} stats.` };
    return { title: "Dead level", sub: tooFew ? "Same LP, and too few games to split them on anything else." : "Same LP, and the stats can’t split them either. Go play." };
  }

  const up: Side = gap > 0 ? "a" : "b";
  const down: Side = up === "a" ? "b" : "a";
  const lp = Math.abs(gap);
  if (statSide === up) {
    return { title: `${name[up]} is better. Sorry, ${name[down]}`, sub: `${lp} LP ahead, and leads in ${leads[up]} of ${judged} stats.` };
  }
  if (statSide === down) {
    return { title: `${name[up]} has the rank, ${name[down]} has the numbers`, sub: `${name[up]} is ${lp} LP ahead, but ${name[down]} leads in ${leads[down]} of ${judged} stats.` };
  }
  return {
    title: `${name[up]} is ${lp} LP ahead`,
    sub: tooFew ? "Too few games to judge the rest, so rank is all there is." : `The stats are split ${leads[up]}–${leads[down]}, so rank settles it.`,
  };
}

// ---- LP over time ----

export interface LpPoint {
  t: number;
  ladder: number;
  /** "Emerald II · 40 LP" */
  label: string;
}

export interface LpTrack {
  points: LpPoint[];
  /** Runs of readings close enough together to join up. */
  runs: LpPoint[][];
  /** The last reading before each hole and the first one after it. */
  holes: [LpPoint, LpPoint][];
}

/** This season's readings (older ones are on another scale), split wherever nothing was saved for a while. */
export function lpTrack(snapshots: SnapshotLike[]): LpTrack {
  const points = snapshotsForWindow(snapshots, new Date(0)).map((s) => ({
    t: s.createdAt.getTime(),
    ladder: snapshotLadderLp(s),
    label: `${prettyTier(s.tier, s.rank)} · ${s.leaguePoints} LP`,
  }));
  const runs: LpPoint[][] = [];
  const holes: [LpPoint, LpPoint][] = [];
  for (const p of points) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && p.t - last.t <= LP_GAP_DAYS * DAY_MS) {
      run.push(p);
      continue;
    }
    if (last) holes.push([last, p]);
    runs.push([p]);
  }
  return { points, runs, holes };
}

// ---- Champions both play ----

export interface SharedChampion {
  championName: string;
  championId: number | null;
  a: { games: number; winrate: number };
  b: { games: number; winrate: number };
  /** null when either has too few games on it. */
  leader: Side | "level" | null;
}

/** Champions both have played, the ones with something to say first. */
export function sharedChampions(a: Rival, b: Rival): SharedChampion[] {
  const statsB = computeChampionStats(b.games);
  const ids = new Map([...a.games, ...b.games].map((g) => [g.championName, g.championId]));
  const out: SharedChampion[] = [];
  for (const [championName, sa] of computeChampionStats(a.games)) {
    const sb = statsB.get(championName);
    if (!sb || championName === "Unknown") continue;
    const side = (s: { games: number; wins: number }) => ({ games: s.games, winrate: Math.round((s.wins / s.games) * 100) });
    const [ra, rb] = [side(sa), side(sb)];
    const enough = Math.min(ra.games, rb.games) >= MIN_SMALL_SAMPLE;
    out.push({
      championName,
      championId: ids.get(championName) || null,
      a: ra,
      b: rb,
      leader: !enough ? null : ra.winrate === rb.winrate ? "level" : ra.winrate > rb.winrate ? "a" : "b",
    });
  }
  const least = (c: SharedChampion) => Math.min(c.a.games, c.b.games);
  return out.sort((x, y) => least(y) - least(x) || y.a.games + y.b.games - (x.a.games + x.b.games));
}

// ---- Together ----

export interface TogetherStats {
  games: number;
  wins: number;
  /** Rounded percent; null with no games. */
  winrate: number | null;
  enough: boolean;
  /** Each one's win rate in games without the other; null with too few of those. */
  apart: Record<Side, number | null>;
  /** Shared games in which each had the better KDA; ties count for neither. */
  betterKda: Record<Side, number>;
}

/** Games on the same team: same match, same result (as in lib/duo-stats.ts). */
export function togetherStats(a: Rival, b: Rival): TogetherStats {
  const gamesB = new Map(b.games.map((g) => [g.matchId, g]));
  const pairs = a.games.flatMap((g) => {
    const other = gamesB.get(g.matchId);
    return other && other.win === g.win ? [[g, other] as const] : [];
  });
  const shared = new Set(pairs.map(([g]) => g.matchId));
  const apart = (r: Rival) => {
    const alone = r.games.filter((g) => !shared.has(g.matchId));
    return alone.length >= MIN_STAT_GAMES ? Math.round(winrateLastN(alone, alone.length)!) : null;
  };
  const betterKda = { a: 0, b: 0 };
  for (const [ga, gb] of pairs) {
    const diff = averageKda([ga])! - averageKda([gb])!;
    if (diff !== 0) betterKda[diff > 0 ? "a" : "b"]++;
  }
  const wins = pairs.filter(([g]) => g.win).length;
  return {
    games: pairs.length,
    wins,
    winrate: pairs.length > 0 ? Math.round((wins / pairs.length) * 100) : null,
    enough: pairs.length >= MIN_SMALL_SAMPLE,
    apart: { a: apart(a), b: apart(b) },
    betterKda,
  };
}

// ---- DB ----

export async function getRivals(idA: string, idB: string, queueType: RankedQueueType): Promise<[Rival, Rival] | null> {
  const players = await prisma.trackedPlayer.findMany({
    where: { id: { in: [idA, idB] } },
    select: {
      id: true,
      gameName: true,
      tagLine: true,
      rankSnapshots: {
        where: { queueType },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, queueType: true, tier: true, rank: true, leaguePoints: true, wins: true, losses: true },
      },
      matchParticipants: {
        where: { match: { queueId: RANKED_QUEUE_ID_BY_TYPE[queueType] }, earlySurrender: false },
        orderBy: { match: { gameStartAt: "desc" } },
        select: {
          matchId: true,
          championId: true,
          championName: true,
          teamPosition: true,
          win: true,
          kills: true,
          deaths: true,
          assists: true,
          cs: true,
          damageDealt: true,
          visionScore: true,
          match: { select: { gameStartAt: true, gameDuration: true } },
        },
      },
    },
  });
  const [a, b] = [idA, idB].map((id): Rival | null => {
    const p = players.find((x) => x.id === id);
    if (!p) return null;
    return {
      id: p.id,
      gameName: p.gameName,
      tagLine: p.tagLine,
      snapshots: p.rankSnapshots,
      games: p.matchParticipants.map(({ match, ...g }) => ({ ...g, ...match })).filter((g) => !isRemake(g)),
    };
  });
  return a && b ? [a, b] : null;
}
