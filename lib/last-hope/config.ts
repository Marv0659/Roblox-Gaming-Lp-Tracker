/**
 * Last Hope: a personal ADC climbing dashboard for one tracked player.
 * Everything here is plain data so client components can import it too.
 */

/** TrackedPlayer.id of the Last Hope player. Override with LAST_HOPE_PLAYER_ID. */
export const LAST_HOPE_PLAYER_ID =
  process.env.LAST_HOPE_PLAYER_ID ?? process.env.NEXT_PUBLIC_LAST_HOPE_PLAYER_ID ?? "cmmrtaoga0004jp04albjc2ty";

export function isLastHopePlayer(trackedPlayerId: string | null | undefined): boolean {
  return !!trackedPlayerId && trackedPlayerId === LAST_HOPE_PLAYER_ID;
}

export const LAST_HOPE_PATH = "/LastHope";

// ------------ Benchmarks ------------

export const BENCHMARK_TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER"] as const;
export type BenchmarkTier = (typeof BENCHMARK_TIERS)[number];
export const DEFAULT_TARGET_TIER: BenchmarkTier = "EMERALD";

export interface TierBenchmark {
  csPerMin: number;
  deaths: number;
  /** Seconds. */
  timeDead: number;
  visionPerMin: number;
  kda: number;
}

/**
 * Bottom-lane averages by rank, all regions, last 30 days.
 * Source: dpm.lol Data Studio (lane=bottom), read 13 Dec 2026. Refresh by hand each split or so.
 */
export const BENCHMARK_SOURCE = "dpm.lol Data Studio · bot lane · all regions · 30 days · read 13 Dec 2026";

export const TIER_BENCHMARKS: Record<BenchmarkTier, TierBenchmark> = {
  IRON: { csPerMin: 5.7, deaths: 7.1, timeDead: 212, visionPerMin: 0.63, kda: 3.18 },
  BRONZE: { csPerMin: 6.05, deaths: 7.3, timeDead: 217, visionPerMin: 0.66, kda: 3.13 },
  SILVER: { csPerMin: 6.49, deaths: 7.3, timeDead: 216, visionPerMin: 0.69, kda: 3.11 },
  GOLD: { csPerMin: 6.85, deaths: 7.2, timeDead: 212, visionPerMin: 0.69, kda: 3.11 },
  PLATINUM: { csPerMin: 7.15, deaths: 7.0, timeDead: 205, visionPerMin: 0.69, kda: 3.13 },
  EMERALD: { csPerMin: 7.41, deaths: 6.9, timeDead: 198, visionPerMin: 0.69, kda: 3.17 },
  DIAMOND: { csPerMin: 7.65, deaths: 6.6, timeDead: 186, visionPerMin: 0.7, kda: 3.26 },
  MASTER: { csPerMin: 7.87, deaths: 6.4, timeDead: 174, visionPerMin: 0.71, kda: 3.3 },
};

/** Bot-lane CS/min per champion, Emerald+, from the same dpm.lol page. Keyed by Riot championName. */
export const CHAMPION_CSM_EMERALD_PLUS: Record<string, number> = {
  Zeri: 8.55,
  Sivir: 8.45,
  Yunara: 8.11,
  Xayah: 8.05,
  Jinx: 7.88,
  Kalista: 7.86,
  Corki: 7.75,
  Kaisa: 7.7,
  Ezreal: 7.44,
  Ashe: 7.12,
  Vayne: 6.97,
};

/** Rules of thumb (not from dpm.lol) for stats it does not publish per rank. */
export const RULE_OF_THUMB = {
  laneCsAt10: 75,
  damageShare: 0.25,
  killParticipation: 0.5,
  /** Gold lead/deficit at 15 that counts as "won/lost lane". */
  laneGoldSwing: 500,
} as const;

// ------------ Goals ------------

export const GOAL_METRICS = {
  csPerMin: { label: "CS / min", unit: "", decimals: 1, defaultComparator: "gte", defaultTarget: 7.5 },
  csAt10: { label: "CS @ 10", unit: "", decimals: 0, defaultComparator: "gte", defaultTarget: 75 },
  deaths: { label: "Deaths", unit: "", decimals: 1, defaultComparator: "lte", defaultTarget: 5 },
  deathsBefore15: { label: "Deaths before 15", unit: "", decimals: 1, defaultComparator: "lte", defaultTarget: 1 },
  damageShare: { label: "Damage share", unit: "%", decimals: 0, defaultComparator: "gte", defaultTarget: 25 },
  killParticipation: { label: "Kill participation", unit: "%", decimals: 0, defaultComparator: "gte", defaultTarget: 50 },
  goldDiffAt15: { label: "Gold diff @ 15", unit: "", decimals: 0, defaultComparator: "gte", defaultTarget: 0 },
  visionPerMin: { label: "Vision / min", unit: "", decimals: 2, defaultComparator: "gte", defaultTarget: 0.7 },
  controlWards: { label: "Control wards", unit: "", decimals: 1, defaultComparator: "gte", defaultTarget: 1 },
  gameStartHour: { label: "Game start hour (local)", unit: "h", decimals: 0, defaultComparator: "lte", defaultTarget: 23 },
} as const;

export type GoalMetric = keyof typeof GOAL_METRICS;
export type GoalComparator = "gte" | "lte";

export function isGoalMetric(v: string): v is GoalMetric {
  return Object.prototype.hasOwnProperty.call(GOAL_METRICS, v);
}

/** Your time zone, for the "game start hour" goal and weekly windows. */
export const LAST_HOPE_TIME_ZONE = process.env.LAST_HOPE_TIME_ZONE ?? "Europe/Copenhagen";

// ------------ Review tags ------------

export const NEGATIVE_TAGS = [
  "Died to gank",
  "Bad back timing",
  "Overextended without vision",
  "Lost a 2v2 trade",
  "Missed CS under tower",
  "Bad teamfight positioning",
  "Threw a lead",
  "Tilted",
] as const;

export const POSITIVE_TAGS = [
  "Won lane",
  "Clean CS",
  "Good teamfight positioning",
  "Tracked the jungler",
  "Good back timing",
  "Played around vision",
  "Stayed calm",
  "Closed the game",
  "Clean game",
] as const;

export const NEUTRAL_TAGS = ["Team gap"] as const;

export const REVIEW_TAG_GROUPS = [
  { tone: "negative", label: "Mistakes", tags: NEGATIVE_TAGS },
  { tone: "positive", label: "Did well", tags: POSITIVE_TAGS },
  { tone: "neutral", label: "Out of my hands", tags: NEUTRAL_TAGS },
] as const;

export type TagTone = (typeof REVIEW_TAG_GROUPS)[number]["tone"];

export const REVIEW_TAGS = [...NEGATIVE_TAGS, ...POSITIVE_TAGS, ...NEUTRAL_TAGS] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];

export function tagTone(tag: string): TagTone {
  if ((POSITIVE_TAGS as readonly string[]).includes(tag)) return "positive";
  if ((NEGATIVE_TAGS as readonly string[]).includes(tag)) return "negative";
  return "neutral";
}

/** Tailwind classes for a performance grade badge (shared by server and client components). */
export function gradeTone(grade: string): string {
  return grade === "S" || grade === "A" ? "bg-win-soft text-win" : grade === "B" ? "bg-brand/15 text-brand" : "bg-loss-soft text-loss";
}
