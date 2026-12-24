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
      <main>{children}</main>
      {/* Riot requires this text, word for word, on everything built with their API. */}
      <footer className="mx-auto w-full max-w-[1280px] px-4 pt-2 pb-28 text-[13px] leading-relaxed text-muted-foreground sm:px-6 md:pb-8">
        Dethrone isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in
        producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot
        Games, Inc.
      </footer>
      <MobileTabBar />
    </div>
  );
}
