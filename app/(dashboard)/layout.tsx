import { DashboardShell } from "@/components/dashboard-shell";
import { prisma } from "@/lib/db";
import { getSyncWarning } from "@/lib/sync/health";
import { formatShortDate, formatTime } from "@/lib/utils";

async function getSyncInfo(): Promise<{ lastSyncLabel: string; playersLabel: string }> {
  const [lastSync, players] = await Promise.all([
    prisma.syncLog
      .findFirst({ where: { ok: true }, orderBy: { startedAt: "desc" }, select: { startedAt: true } })
      .catch(() => null),
    prisma.trackedPlayer.count(),
  ]);
  const playersLabel = `${players} player${players === 1 ? "" : "s"}`;
  if (!lastSync) return { lastSyncLabel: "Not synced yet", playersLabel };
  const at = lastSync.startedAt;
  const today = formatShortDate(new Date()) === formatShortDate(at);
  return { lastSyncLabel: `Synced ${today ? formatTime(at) : `${formatShortDate(at)} ${formatTime(at)}`}`, playersLabel };
}

export default async function DashboardLayout({
  children,
}: { children: React.ReactNode }) {
  const [info, syncWarning] = await Promise.all([getSyncInfo(), getSyncWarning()]);
  return <DashboardShell {...info} syncWarning={syncWarning}>{children}</DashboardShell>;
}
