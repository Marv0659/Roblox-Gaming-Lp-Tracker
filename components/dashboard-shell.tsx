import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { AppHeader, MobileTabBar } from "@/components/app-nav";
import type { SyncWarning } from "@/lib/sync/health";

export function DashboardShell({
  children,
  lastSyncLabel,
  playersLabel,
  syncWarning,
}: {
  children: React.ReactNode;
  lastSyncLabel: string;
  playersLabel: string;
  syncWarning: SyncWarning | null;
}) {
  return (
    <div className="min-h-screen">
      <AppHeader lastSyncLabel={lastSyncLabel} playersLabel={playersLabel} />
      {syncWarning && (
        <div className="mx-auto mt-4 w-full max-w-[1280px] px-4 sm:px-6">
          <div role="status" className="flex items-start gap-3 rounded-2xl bg-loss-soft px-4 py-3.5 text-[15px]">
            <TriangleAlert className="mt-0.5 size-5 shrink-0 text-loss" aria-hidden />
            <p>
              <strong className="font-bold">{syncWarning.title}.</strong> {syncWarning.text}{" "}
              <Link href="/settings" className="font-semibold whitespace-nowrap underline underline-offset-2">
                See the sync log
              </Link>
            </p>
          </div>
        </div>
      )}
      <main className="pb-24 md:pb-6">{children}</main>
      <MobileTabBar />
    </div>
  );
}
