import { AppHeader, MobileTabBar } from "@/components/app-nav";

export function DashboardShell({
  children,
  lastSyncLabel,
  playersLabel,
}: {
  children: React.ReactNode;
  lastSyncLabel: string;
  playersLabel: string;
}) {
  return (
    <div className="min-h-screen">
      <AppHeader lastSyncLabel={lastSyncLabel} playersLabel={playersLabel} />
      <main className="pb-24 md:pb-6">{children}</main>
      <MobileTabBar />
    </div>
  );
}
