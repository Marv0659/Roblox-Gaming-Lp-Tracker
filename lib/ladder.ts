/**
 * Home page ladder: groups the leaderboard into rank steps and works out the headline,
 * the closest race and each player's LP change. Everything but the last section is pure.
 */

import { prisma } from "@/lib/db";
import { daysAgo, lpChangeInWindow } from "@/lib/derived-stats";
import { getLastSnapshotsBefore, type LeaderboardEntry } from "@/lib/leaderboard";
import { prettyTier, rankToLadderLp } from "@/lib/rank-utils";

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

export const LADDER_WINDOW_DAYS = 30;
/** Names listed on a step before "+n more". */
export const MAX_NAMES_PER_STEP = 5;
/** More steps than this don't fit side by side; the page then uses the small version without names. */
export const MAX_STAIRCASE_STEPS = 7;

export type LadderEntry = LeaderboardEntry & {
  /** LP change over the window; null when there is nothing to compare. */
  change: number | null;
  /** Tier held when the window opened; null when unknown. */
  tierBefore: string | null;
};

export interface LadderStep {
  tier: string;
  entries: LadderEntry[];
}

/** Every rank from the lowest one in use to one above the highest, lowest first. Entries stay in ladder order. */
export function ladderSteps(entries: LadderEntry[]): LadderStep[] {
  const used = entries.map((e) => TIERS.indexOf(e.tier as (typeof TIERS)[number])).filter((i) => i >= 0);
  if (used.length === 0) return [];
  const last = Math.min(Math.max(...used) + 1, TIERS.length - 1);
  return TIERS.slice(Math.min(...used), last + 1).map((tier) => ({
    tier,
    entries: entries.filter((e) => e.tier === tier),
  }));
}

const STEP_RISE = 28;
const STEP_MIN = 120;
const NAME_ROW = 27;
const STEP_CHROME = 58;

/** Pixel height per step: each is higher than the one below, and tall enough for its names. */
export function stepHeights(steps: LadderStep[]): number[] {
  const needed = steps.map(({ entries }) => {
    const rows = Math.min(entries.length, MAX_NAMES_PER_STEP) + (entries.length > MAX_NAMES_PER_STEP ? 1 : 0);
    return STEP_CHROME + rows * NAME_ROW;
  });
  const base = Math.max(STEP_MIN, ...needed.map((h, i) => h - i * STEP_RISE));
  return steps.map((_, i) => base + i * STEP_RISE);
}

function lpGap(a: LadderEntry, b: LadderEntry): number {
  return rankToLadderLp(a) - rankToLadderLp(b);
}

const tierIndex = (tier: string | null) => TIERS.indexOf(tier as (typeof TIERS)[number]);

export function ladderHeadline(entries: LadderEntry[], flex: boolean): { title: string; sub: string } {
  const [first, second] = entries;
  if (!first) return { title: "Nobody is ranked yet", sub: "Play your placements and sync to start the ladder." };

  const where = flex ? " flex" : "";
  const gap = second ? lpGap(first, second) : 0;
  const title = !second
    ? `${first.gameName} leads${where} alone`
    : gap === 0
      ? `${first.gameName} and ${second.gameName} are level${flex ? " in flex" : ""}`
      : `${first.gameName} leads${where} by ${gap} LP`;

  const before = tierIndex(first.tierBefore);
  const now = tierIndex(first.tier);
  const next = second && gap > 0 ? `${second.gameName} is next in line` : null;
  const join = (lead: string, word: "and" | "but") => (next ? `${lead}, ${word} ${next}.` : `${lead}.`);

  if (before > now) return { title, sub: join(`The leader has slipped out of ${prettyTier(first.tierBefore!)}`, "and") };
  if (before >= 0 && before < now) return { title, sub: join(`The leader has climbed into ${prettyTier(first.tier)}`, "and") };
  if (first.change && first.change > 0) return { title, sub: join(`Up ${first.change} LP in ${LADDER_WINDOW_DAYS} days`, "but") };
  if (first.change && first.change < 0) return { title, sub: join(`Down ${-first.change} LP in ${LADDER_WINDOW_DAYS} days`, "and") };
  return { title, sub: next ? `${next}.` : "Somebody should catch up." };
}

/** Smallest gap between two neighbours. The top two are already the headline, so they only count when alone. */
export function closestRace(entries: LadderEntry[]): { ahead: LadderEntry; behind: LadderEntry; gap: number } | null {
  let best: { ahead: LadderEntry; behind: LadderEntry; gap: number } | null = null;
  for (let i = entries.length > 2 ? 1 : 0; i < entries.length - 1; i++) {
    const gap = lpGap(entries[i], entries[i + 1]);
    if (!best || gap < best.gap) best = { ahead: entries[i], behind: entries[i + 1], gap };
  }
  return best;
}

/** What to write on a rank nobody holds: who was there when the window opened, if anyone. */
export function emptyStepNote(tier: string, entries: LadderEntry[]): string {
  const were = entries.filter((e) => e.tierBefore === tier).map((e) => e.gameName);
  if (were.length === 0) return "Nobody yet.";
  if (were.length > 2) return `Empty. ${were.length} of you were here ${LADDER_WINDOW_DAYS} days ago.`;
  return `Empty. ${were.join(" and ")} ${were.length === 1 ? "was" : "were"} here ${LADDER_WINDOW_DAYS} days ago.`;
}

// ---- DB ----

/** Adds each player's LP change and starting tier over the last LADDER_WINDOW_DAYS days. */
export async function withLadderChange(entries: LeaderboardEntry[], queueType: string): Promise<LadderEntry[]> {
  const since = daysAgo(LADDER_WINDOW_DAYS);
  const [recent, baselines] = await Promise.all([
    prisma.rankSnapshot.findMany({
      where: { queueType, createdAt: { gte: since } },
      select: {
        trackedPlayerId: true,
        tier: true,
        rank: true,
        leaguePoints: true,
        wins: true,
        losses: true,
        createdAt: true,
      },
    }),
    getLastSnapshotsBefore(queueType, since),
  ]);
  return entries.map((e) => {
    const baseline = baselines.get(e.id) ?? [];
    const mine = recent.filter((s) => s.trackedPlayerId === e.id);
    // No snapshot since the window opened means the rank hasn't moved.
    const change = mine.length === 0 && baseline.length > 0 ? 0 : lpChangeInWindow([...baseline, ...mine], since);
    return { ...e, change, tierBefore: baseline[0]?.tier ?? null };
  });
}
