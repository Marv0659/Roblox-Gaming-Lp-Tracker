/**
 * League of Legends rules the whole app shares: rank order, the two ranked queues and what
 * counts as a remake. They live here only, so a fix can't miss a copy somewhere else.
 * No database access, so pages in the browser can use it too.
 */

// ---- Ranks ----

/** Lowest to highest. */
export const TIERS = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const;
export type Tier = (typeof TIERS)[number];

/** No divisions, and one shared LP ladder with no cap. */
export const APEX_TIERS: readonly string[] = ["MASTER", "GRANDMASTER", "CHALLENGER"];

/** Position in TIERS, or -1 for anything else. */
export function tierIndex(tier: string | null | undefined): number {
  return TIERS.indexOf(tier as Tier);
}

/** Worst to best; Master and above have no division (""). */
const DIVISIONS = ["IV", "III", "II", "I", ""];

/** 0 for IV up to 3 for I, 4 for no division (Master and above), -1 for anything else. */
export function divisionIndex(rank: string): number {
  return DIVISIONS.indexOf(rank);
}

// ---- Ranked queues ----

/** Queue names in rank snapshots (league-v4). */
export const SOLO_QUEUE = "RANKED_SOLO_5x5";
export const FLEX_QUEUE = "RANKED_FLEX_SR";
export type RankedQueueType = typeof SOLO_QUEUE | typeof FLEX_QUEUE;

/** Queue ids on matches (match-v5). */
export const SOLO_QUEUE_ID = 420;
export const FLEX_QUEUE_ID = 440;
export const RANKED_QUEUE_IDS = [SOLO_QUEUE_ID, FLEX_QUEUE_ID] as const;

export const RANKED_QUEUE_ID_BY_TYPE: Record<RankedQueueType, number> = {
  [SOLO_QUEUE]: SOLO_QUEUE_ID,
  [FLEX_QUEUE]: FLEX_QUEUE_ID,
};

export const QUEUE_TYPE_BY_ID: Record<number, RankedQueueType> = {
  [SOLO_QUEUE_ID]: SOLO_QUEUE,
  [FLEX_QUEUE_ID]: FLEX_QUEUE,
};

export const QUEUE_LABEL_BY_TYPE: Record<RankedQueueType, string> = {
  [SOLO_QUEUE]: "Solo / Duo",
  [FLEX_QUEUE]: "Flex 5v5",
};

export function isRankedQueueId(queueId: number): boolean {
  return queueId === SOLO_QUEUE_ID || queueId === FLEX_QUEUE_ID;
}

/** "Solo" or "Flex", for lists of games. */
export function queueShortLabel(queueId: number): string {
  return queueId === FLEX_QUEUE_ID ? "Flex" : "Solo";
}

// ---- Remakes ----

/** Shorter games count as remakes. Rows synced before Riot's own flag was saved only have this. */
export const REMAKE_THRESHOLD_SECONDS = 210;

/** Riot's remake flag when the row has it, and the game's length either way. */
export function isRemake(game: { gameDuration: number; earlySurrender?: boolean | null }): boolean {
  return game.earlySurrender === true || game.gameDuration < REMAKE_THRESHOLD_SECONDS;
}
