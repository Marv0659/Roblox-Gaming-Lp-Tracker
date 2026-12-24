/**
 * Throne history: who has been number 1 in the group, for how long, and who took it from them.
 * Worked out from rank snapshots, one queue at a time. Everything but the last section is pure.
 *
 * Snapshots are only stored when a sync finds a change, so a takeover is dated by the sync that
 * caught it. `notBefore` says how much earlier it may really have happened.
 */

import { prisma } from "@/lib/db";
import { rankToLadderLp } from "@/lib/rank-utils";
import { formatLongDay, startOfAppDay } from "@/lib/utils";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Players were being added one by one at first, so nothing in this first stretch counts as a takeover. */
export const SETUP_MS = DAY;
/**
 * Players are synced one after another, so for a moment one has a fresh rank and the other an old one.
 * A lead only counts if it survives this long: a full round of the cron job, with room to spare.
 */
export const SETTLE_MS = 30 * MINUTE;
/** Up to this much doubt is "around" a date. More than this is "by" a date. */
const AROUND_MS = 3 * DAY;

export interface ThroneSnapshot {
  trackedPlayerId: string;
  queueType: string;
  createdAt: Date;
  tier: string;
  rank: string;
  leaguePoints: number;
}

export interface Reign {
  playerId: string;
  /**
   * start: already led when tracking got going. takeover: passed the holder.
   * arrival: showed up on the ladder with a better rank, so nobody was really beaten.
   */
  how: "start" | "takeover" | "arrival";
  from: Date;
  /** Set when the change happened somewhere between this moment and `from`; null when `from` is all we need. */
  notBefore: Date | null;
  /** null while still on the throne. */
  to: Date | null;
  ms: number;
}

export interface Throne {
  /** Oldest first; the last one is the current holder. */
  reigns: Reign[];
  /** Total time per player, longest first. */
  totals: { playerId: string; ms: number; reigns: number }[];
  /** Best player behind the current holder. */
  next: { playerId: string; gap: number } | null;
  /** The nearest anyone has come during the current reign. */
  closest: { playerId: string; gap: number; at: Date } | null;
}

/** Highest value wins; on a tie the first of `preferred` stays ahead. */
function topPlayer(lp: Map<string, number>, preferred: (string | undefined)[], except?: string): string | undefined {
  const ids = [...preferred.filter((id) => id != null && lp.has(id)), ...lp.keys()] as string[];
  let best: string | undefined;
  for (const id of ids) {
    if (id !== except && (best == null || lp.get(id)! > lp.get(best)!)) best = id;
  }
  return best;
}

export function computeThrone(snapshots: ThroneSnapshot[], queueType: string, now: Date): Throne {
  const all = [...snapshots].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const events = all.filter((s) => s.queueType === queueType);
  if (events.length === 0) return { reigns: [], totals: [], next: null, closest: null };

  /** A sync checks both queues, so a snapshot in either one proves the player's rank was checked then. */
  const checks = new Map<string, number[]>();
  for (const s of all) {
    const times = checks.get(s.trackedPlayerId) ?? [];
    times.push(s.createdAt.getTime());
    checks.set(s.trackedPlayerId, times);
  }
  const firstRanked = new Map<string, number>();
  for (const s of events) {
    if (!firstRanked.has(s.trackedPlayerId)) firstRanked.set(s.trackedPlayerId, s.createdAt.getTime());
  }

  /** Last moment before `at` when the ranks that changed around `at` were known to be the old ones. */
  function lastKnownBefore(at: number, playerIds: string[]): Date | null {
    const windowStart = at - SETTLE_MS;
    const changed = playerIds.filter((id) =>
      events.some((s) => s.trackedPlayerId === id && s.createdAt.getTime() >= windowStart && s.createdAt.getTime() <= at)
    );
    const known = changed
      .map((id) => checks.get(id)!.filter((t) => t < windowStart).at(-1))
      .filter((t): t is number => t != null);
    return known.length > 0 ? new Date(Math.min(...known)) : null;
  }

  const lp = new Map<string, number>();
  const reigns: Reign[] = [];
  const setupEnd = events[0].createdAt.getTime() + SETUP_MS;
  let candidate: { id: string; since: number } | null = null;
  let closest: Throne["closest"] = null;

  function crown(playerId: string, how: Reign["how"], from: Date, notBefore: Date | null) {
    const previous = reigns.at(-1);
    if (previous) {
      previous.to = from;
      // Nobody can lose the throne before they got it.
      const earliest = previous.notBefore ?? previous.from;
      if (notBefore && notBefore < earliest) notBefore = earliest;
    }
    reigns.push({ playerId, how, from, notBefore, to: null, ms: 0 });
    closest = null;
  }

  events.forEach((event, i) => {
    const at = event.createdAt.getTime();
    const nextAt = events[i + 1]?.createdAt.getTime() ?? Infinity;
    lp.set(event.trackedPlayerId, rankToLadderLp(event));

    if (reigns.length === 0) {
      if (nextAt <= setupEnd) return;
      const id = topPlayer(lp, [])!;
      crown(id, "start", new Date(firstRanked.get(id)!), null);
    }

    const holder = reigns.at(-1)!.playerId;
    const top = topPlayer(lp, [holder, candidate?.id])!;
    if (top === holder) candidate = null;
    else if (candidate?.id !== top) candidate = { id: top, since: at };

    // Wait for the rest of the sync round before believing it. The newest state has nothing to wait for.
    if (candidate && nextAt - candidate.since > SETTLE_MS) {
      const { id, since } = candidate;
      const arrived = since - firstRanked.get(id)! <= SETTLE_MS;
      crown(id, arrived ? "arrival" : "takeover", new Date(since), arrived ? null : lastKnownBefore(since, [id, holder]));
      candidate = null;
    }

    if (!candidate && nextAt - at > SETTLE_MS) {
      const current = reigns.at(-1)!.playerId;
      const rival = topPlayer(lp, [], current);
      if (rival) {
        const gap = lp.get(current)! - lp.get(rival)!;
        if (!closest || gap < closest.gap) closest = { playerId: rival, gap, at: event.createdAt };
      }
    }
  });

  const totals = new Map<string, Throne["totals"][number]>();
  for (const r of reigns) {
    r.ms = Math.max(0, (r.to ?? now).getTime() - r.from.getTime());
    const total = totals.get(r.playerId) ?? { playerId: r.playerId, ms: 0, reigns: 0 };
    total.ms += r.ms;
    total.reigns += 1;
    totals.set(r.playerId, total);
  }

  const holder = reigns.at(-1)!.playerId;
  const rival = topPlayer(lp, [], holder);
  return {
    reigns,
    totals: [...totals.values()].sort((a, b) => b.ms - a.ms),
    next: rival ? { playerId: rival, gap: lp.get(holder)! - lp.get(rival)! } : null,
    closest,
  };
}

// ---- Wording ----

type Certainty = "exact" | "around" | "by";

/** How sure we are about the day a reign began. */
export function startCertainty(r: Pick<Reign, "from" | "notBefore">): Certainty {
  if (!r.notBefore || r.notBefore >= startOfAppDay(r.from)) return "exact";
  return r.from.getTime() - r.notBefore.getTime() <= AROUND_MS ? "around" : "by";
}

/** "on 3 April", "around 3 April", "by 3 April", or plain "today" and "yesterday" when that is certain. */
export function startDay(r: Pick<Reign, "from" | "notBefore">, now: Date): string {
  const day = formatLongDay(r.from, now);
  const certainty = startCertainty(r);
  if (day !== "Today" && day !== "Yesterday") return `${certainty === "exact" ? "on" : certainty} ${day}`;
  // "Around today" says nothing, so an uncertain day keeps its date.
  return certainty === "exact" ? day.toLowerCase() : `${certainty} ${formatLongDay(r.from, new Date(r.from.getTime() + 2 * DAY))}`;
}

/** "3 hours", "1 day", "284 days". */
export function throneTime(ms: number): string {
  const hours = Math.floor(ms / (60 * MINUTE));
  if (hours < 1) return "less than an hour";
  const [n, unit] = hours < 24 ? [hours, "hour"] : [Math.floor(ms / DAY), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** Length of a reign. `next` is the reign after it, whose start may also be uncertain. */
export function reignTime(r: Reign, next?: Reign): string {
  const time = throneTime(r.ms);
  if (!r.to) return startCertainty(r) === "exact" ? time : `at least ${time}`;
  const exact = startCertainty(r) === "exact" && (!next || startCertainty(next) === "exact");
  return exact ? time : `about ${time}`;
}

// ---- DB ----

export async function getThrone(queueType: string, now: Date = new Date()): Promise<Throne> {
  const snapshots = await prisma.rankSnapshot.findMany({
    orderBy: { createdAt: "asc" },
    select: { trackedPlayerId: true, queueType: true, createdAt: true, tier: true, rank: true, leaguePoints: true },
  });
  return computeThrone(snapshots, queueType, now);
}
