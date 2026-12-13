/**
 * Last Hope aggregates. Pure functions over a flat per-game shape; callers map from Prisma.
 */
import { GOAL_METRICS, RULE_OF_THUMB, tagTone, type GoalComparator, type GoalMetric, type TagTone, type TierBenchmark } from "./config";

export interface LastHopeGame {
  participantId: string;
  riotMatchId: string;
  matchRowId: string;
  gameStartAt: Date;
  /** Seconds. */
  gameDuration: number;
  queueId: number;
  win: boolean;
  championId: number;
  championName: string;
  teamPosition: string | null;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  visionScore: number;
  damageShare: number | null;
  killParticipation: number | null;
  timeSpentDead: number | null;
  laneCsAt10: number | null;
  controlWards: number | null;
  soloKills: number | null;
  opponentChampionId: number | null;
  opponentChampionName: string | null;
  enemySupportChampionName: string | null;
  allySupportChampionName: string | null;
  laning: {
    csAt10: number;
    csAt15: number;
    csDiffAt15: number | null;
    goldDiffAt15: number | null;
    xpDiffAt15: number | null;
    deathsBefore15: number;
    firstItemAt: number | null;
  } | null;
  /** Local hour (0–23) the game started, in the Last Hope time zone. */
  startHourLocal: number;
  review: { tags: string[]; note: string | null } | null;
}

const minutes = (g: LastHopeGame) => Math.max(1, g.gameDuration / 60);

/** CS @ 10 prefers the timeline value (lane + jungle), falls back to Riot's lane-minion challenge. */
export function csAt10(g: LastHopeGame): number | null {
  return g.laning?.csAt10 ?? g.laneCsAt10;
}

export function metricValue(g: LastHopeGame, metric: GoalMetric): number | null {
  switch (metric) {
    case "csPerMin":
      return g.cs / minutes(g);
    case "csAt10":
      return csAt10(g);
    case "deaths":
      return g.deaths;
    case "deathsBefore15":
      return g.laning?.deathsBefore15 ?? null;
    case "damageShare":
      return g.damageShare != null ? g.damageShare * 100 : null;
    case "killParticipation":
      return g.killParticipation != null ? g.killParticipation * 100 : null;
    case "goldDiffAt15":
      return g.laning?.goldDiffAt15 ?? null;
    case "visionPerMin":
      return g.visionScore / minutes(g);
    case "controlWards":
      return g.controlWards;
    case "gameStartHour":
      // Treat 0–5 AM as 24–29 so "start before 23:00" fails for a 1 AM game.
      return g.startHourLocal < 6 ? g.startHourLocal + 24 : g.startHourLocal;
  }
}

export function mean(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export interface Averages {
  games: number;
  wins: number;
  winrate: number | null;
  csPerMin: number | null;
  csAt10: number | null;
  csAt15: number | null;
  deaths: number | null;
  timeDead: number | null;
  kda: number | null;
  damageShare: number | null;
  killParticipation: number | null;
  visionPerMin: number | null;
  goldDiffAt15: number | null;
  csDiffAt15: number | null;
  deathsBefore15: number | null;
  /** % of games with laning data and no deaths before 15. */
  cleanLaneRate: number | null;
  firstItemAt: number | null;
  laningGames: number;
}

export function averages(games: LastHopeGame[]): Averages {
  const wins = games.filter((g) => g.win).length;
  const k = games.reduce((a, g) => a + g.kills + g.assists, 0);
  const d = games.reduce((a, g) => a + g.deaths, 0);
  return {
    games: games.length,
    wins,
    winrate: games.length ? (wins / games.length) * 100 : null,
    csPerMin: mean(games.map((g) => metricValue(g, "csPerMin"))),
    csAt10: mean(games.map(csAt10)),
    csAt15: mean(games.map((g) => g.laning?.csAt15)),
    deaths: mean(games.map((g) => g.deaths)),
    timeDead: mean(games.map((g) => g.timeSpentDead)),
    kda: games.length ? k / Math.max(1, d) : null,
    damageShare: mean(games.map((g) => g.damageShare)),
    killParticipation: mean(games.map((g) => g.killParticipation)),
    visionPerMin: mean(games.map((g) => metricValue(g, "visionPerMin"))),
    goldDiffAt15: mean(games.map((g) => g.laning?.goldDiffAt15)),
    csDiffAt15: mean(games.map((g) => g.laning?.csDiffAt15)),
    deathsBefore15: mean(games.map((g) => g.laning?.deathsBefore15)),
    cleanLaneRate: (() => {
      const withLaning = games.filter((g) => g.laning);
      return withLaning.length
        ? (withLaning.filter((g) => g.laning!.deathsBefore15 === 0).length / withLaning.length) * 100
        : null;
    })(),
    firstItemAt: mean(games.map((g) => g.laning?.firstItemAt)),
    laningGames: games.filter((g) => g.laning).length,
  };
}

export interface GroupRow extends Averages {
  key: string;
  championId: number | null;
}

/** Group games by a key (champion, enemy ADC, enemy support) and average each group. Most played first. */
export function groupBy(
  games: LastHopeGame[],
  keyOf: (g: LastHopeGame) => string | null,
  idOf: (g: LastHopeGame) => number | null = () => null
): GroupRow[] {
  const groups = new Map<string, LastHopeGame[]>();
  for (const g of games) {
    const key = keyOf(g);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(g);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({ key, championId: idOf(list[0]), ...averages(list) }))
    .sort((a, b) => b.games - a.games || (b.winrate ?? 0) - (a.winrate ?? 0));
}

export type LaneState = "ahead" | "even" | "behind";

export function laneState(g: LastHopeGame, swing: number = RULE_OF_THUMB.laneGoldSwing): LaneState | null {
  const diff = g.laning?.goldDiffAt15;
  if (diff == null) return null;
  if (diff >= swing) return "ahead";
  if (diff <= -swing) return "behind";
  return "even";
}

export type LaneVsGame = Record<LaneState, { wins: number; losses: number }>;

/** Lane result at 15 crossed with game result: separates "lost lane" from "lost after lane". */
export function laneVsGame(games: LastHopeGame[], swing?: number): LaneVsGame {
  const out: LaneVsGame = {
    ahead: { wins: 0, losses: 0 },
    even: { wins: 0, losses: 0 },
    behind: { wins: 0, losses: 0 },
  };
  for (const g of games) {
    const s = laneState(g, swing);
    if (!s) continue;
    if (g.win) out[s].wins++;
    else out[s].losses++;
  }
  return out;
}

export interface GoalProgress {
  games: number;
  hits: number;
  hitRate: number | null;
  average: number | null;
  /** Average meets the target. */
  onTrack: boolean | null;
}

export function meetsGoal(value: number, comparator: GoalComparator, target: number, metric: GoalMetric): boolean {
  const t = metric === "gameStartHour" && target < 6 ? target + 24 : target;
  return comparator === "gte" ? value >= t : value <= t;
}

export function goalProgress(
  goal: { metric: GoalMetric; comparator: GoalComparator; target: number },
  games: LastHopeGame[]
): GoalProgress {
  const values = games
    .map((g) => metricValue(g, goal.metric))
    .filter((v): v is number => v != null && Number.isFinite(v));
  const hits = values.filter((v) => meetsGoal(v, goal.comparator, goal.target, goal.metric)).length;
  const average = mean(values);
  return {
    games: values.length,
    hits,
    hitRate: values.length ? (hits / values.length) * 100 : null,
    average,
    onTrack: average == null ? null : meetsGoal(average, goal.comparator, goal.target, goal.metric),
  };
}

export function formatMetric(metric: GoalMetric, value: number | null): string {
  if (value == null) return "—";
  const m = GOAL_METRICS[metric];
  if (metric === "gameStartHour") {
    const h = Math.round(value) % 24;
    return `${String(h).padStart(2, "0")}:00`;
  }
  return `${value.toFixed(m.decimals)}${m.unit}`;
}

export interface TagCount {
  tag: string;
  tone: TagTone;
  count: number;
  wins: number;
  losses: number;
}

export function tagSummary(games: LastHopeGame[]): TagCount[] {
  const map = new Map<string, TagCount>();
  for (const g of games) {
    for (const tag of g.review?.tags ?? []) {
      const row = map.get(tag) ?? { tag, tone: tagTone(tag), count: 0, wins: 0, losses: 0 };
      row.count++;
      if (g.win) row.wins++;
      else row.losses++;
      map.set(tag, row);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

export interface ReviewSummary {
  reviewed: number;
  /** Most common mistake in the last `window` reviewed games. */
  focus: { tag: string; count: number; of: number } | null;
  /** Most common positive in the last `window` reviewed games. */
  strength: { tag: string; count: number; of: number } | null;
  tags: TagCount[];
  notes: { participantId: string; championName: string; win: boolean; gameStartAt: Date; note: string }[];
}

/** Games are newest first. */
export function reviewSummary(games: LastHopeGame[], window = 10, maxNotes = 5): ReviewSummary {
  const reviewed = games.filter((g) => g.review && (g.review.tags.length > 0 || g.review.note));
  const recent = reviewed.slice(0, window);
  const top = (tone: TagTone) => {
    const t = tagSummary(recent).find((x) => x.tone === tone);
    return t ? { tag: t.tag, count: t.count, of: recent.length } : null;
  };
  return {
    reviewed: reviewed.length,
    focus: top("negative"),
    strength: top("positive"),
    tags: tagSummary(reviewed),
    notes: reviewed
      .filter((g) => g.review?.note)
      .slice(0, maxNotes)
      .map((g) => ({
        participantId: g.participantId,
        championName: g.championName,
        win: g.win,
        gameStartAt: g.gameStartAt,
        note: g.review!.note!,
      })),
  };
}

// ------------ Performance score ------------


export type ScorePillar = "lane" | "fights" | "farm";

export interface PerformanceScore {
  /** 0–100. 50 = exactly the target rank's average (or the rule-of-thumb target). */
  overall: number;
  grade: string;
  pillars: Record<ScorePillar, number | null>;
}

const PILLAR_WEIGHTS: Record<ScorePillar, number> = { lane: 0.35, fights: 0.4, farm: 0.25 };

/**
 * One metric → 0–100. `spread` is how far from the benchmark counts as a full 50 points
 * better or worse.
 */
function metricScore(value: number | null | undefined, bench: number, spread: number, lowerIsBetter = false): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const delta = (lowerIsBetter ? bench - value : value - bench) / spread;
  return Math.max(0, Math.min(100, 50 + 50 * delta));
}

export function scoreGrade(score: number): string {
  if (score >= 80) return "S";
  if (score >= 65) return "A";
  if (score >= 50) return "B";
  if (score >= 35) return "C";
  return "D";
}

/**
 * Performance score for one game, measured against a target rank. The result (win/loss) is NOT an input:
 * the score is about how you played, so a strong game in a loss still scores well.
 * - Lane: CS@10, gold and CS diff at 15 vs your lane opponent, deaths before 15
 * - Fights: damage share, kill participation, deaths, time dead
 * - Farm & vision: CS/min, vision/min
 */
export function performanceScore(g: LastHopeGame, bench: TierBenchmark): PerformanceScore {
  const mins = Math.max(1, g.gameDuration / 60);
  // Time dead scales with game length; compare per 30 minutes.
  const timeDeadPer30 = g.timeSpentDead != null ? (g.timeSpentDead / mins) * 30 : null;
  const avg = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const pillars: Record<ScorePillar, number | null> = {
    lane: avg([
      metricScore(csAt10(g), RULE_OF_THUMB.laneCsAt10, 20),
      metricScore(g.laning?.goldDiffAt15, 0, 1500),
      metricScore(g.laning?.csDiffAt15, 0, 25),
      metricScore(g.laning?.deathsBefore15, 1, 1.5, true),
    ]),
    fights: avg([
      metricScore(g.damageShare, RULE_OF_THUMB.damageShare, 0.12),
      metricScore(g.killParticipation, RULE_OF_THUMB.killParticipation, 0.25),
      metricScore(g.deaths, bench.deaths, 4, true),
      metricScore(timeDeadPer30, bench.timeDead, 150, true),
    ]),
    farm: avg([
      metricScore(g.cs / mins, bench.csPerMin, 1.5),
      metricScore(g.visionScore / mins, bench.visionPerMin, 0.4),
    ]),
  };
  let total = 0;
  let weight = 0;
  for (const k of Object.keys(PILLAR_WEIGHTS) as ScorePillar[]) {
    const p = pillars[k];
    if (p == null) continue;
    total += p * PILLAR_WEIGHTS[k];
    weight += PILLAR_WEIGHTS[k];
  }
  const overall = weight ? total / weight : 50;
  return { overall, grade: scoreGrade(overall), pillars };
}
