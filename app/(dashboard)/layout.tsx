import { DashboardShell } from "@/components/dashboard-shell";
import { getSyncSummary, getSyncWarning } from "@/lib/cached-data";
import { formatShortDate, formatTime } from "@/lib/utils";

async function getSyncInfo(): Promise<{ lastSyncLabel: string; playersLabel: string }> {
  const { lastSyncAt: at, players } = await getSyncSummary();
  const playersLabel = `${players} player${players === 1 ? "" : "s"}`;
  if (!at) return { lastSyncLabel: "Not synced yet", playersLabel };
  const today = formatShortDate(new Date()) === formatShortDate(at);
  return { lastSyncLabel: `Synced ${today ? formatTime(at) : `${formatShortDate(at)} ${formatTime(at)}`}`, playersLabel };
}

export default async function DashboardLayout({
  children,
}: { children: React.ReactNode }) {
  const [info, syncWarning] = await Promise.all([getSyncInfo(), getSyncWarning()]);
  return <DashboardShell {...info} syncWarning={syncWarning}>{children}</DashboardShell>;
}
