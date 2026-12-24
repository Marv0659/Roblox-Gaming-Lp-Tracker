/**
 * Is automatic sync still running? It once stopped for months without anyone noticing, because
 * manual syncs kept the "Synced" label fresh. So only cron runs count here.
 */

import { prisma } from "@/lib/db";
import { formatLongDay, formatTime } from "@/lib/utils";

/** Quiet for this long means something is wrong. Leaves room for a few missed runs in a row. */
export const SYNC_STALE_MS = 60 * 60 * 1000;

const CRON_TRIGGERS = ["CRON_ALL", "CRON_STEP"];

export interface CronHistory {
  /** Latest cron run that worked. */
  lastOk: Date | null;
  /** Latest cron run, whether or not it worked. */
  lastRun: Date | null;
  /** Oldest run of any kind still in the log (it is kept for 30 days). */
  oldestLog: Date | null;
}

export interface SyncWarning {
  title: string;
  text: string;
}

function moment(at: Date, now: Date): string {
  const day = formatLongDay(at, now);
  return `${day === "Today" || day === "Yesterday" ? day.toLowerCase() : day} at ${formatTime(at)}`;
}

/** null when all is well, or when nothing was ever synced (a new or local install). */
export function syncWarning({ lastOk, lastRun, oldestLog }: CronHistory, now: Date): SyncWarning | null {
  const isStale = (at: Date) => now.getTime() - at.getTime() > SYNC_STALE_MS;
  const since = lastOk ?? oldestLog;
  if (!since || !isStale(since)) return null;

  const when = lastOk ? `since ${moment(lastOk, now)}` : `since ${moment(since, now)} or longer`;
  if (lastRun && !isStale(lastRun)) {
    return { title: "Automatic sync keeps failing", text: `It still runs, but nothing has worked ${when}. Ranks and games may be out of date.` };
  }
  return { title: "Automatic sync has stopped", text: `Nothing has come in by itself ${when}. Ranks and games may be out of date.` };
}

export async function getSyncWarning(now: Date = new Date()): Promise<SyncWarning | null> {
  const newest = (where: { ok?: boolean }) =>
    prisma.syncLog.findFirst({
      where: { ...where, trigger: { in: CRON_TRIGGERS } },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });
  try {
    const lastOk = (await newest({ ok: true }))?.startedAt ?? null;
    // The normal case: one small query.
    if (lastOk && now.getTime() - lastOk.getTime() <= SYNC_STALE_MS) return null;
    const [lastRun, oldest] = await Promise.all([
      newest({}),
      prisma.syncLog.findFirst({ orderBy: { startedAt: "asc" }, select: { startedAt: true } }),
    ]);
    return syncWarning({ lastOk, lastRun: lastRun?.startedAt ?? null, oldestLog: oldest?.startedAt ?? null }, now);
  } catch (e) {
    // A warning that can't be worked out must not take the whole site down.
    console.error("Could not check the sync log", e);
    return null;
  }
}
