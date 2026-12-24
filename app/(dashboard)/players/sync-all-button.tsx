"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { syncAllTrackedPlayers } from "@/app/actions/players";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function SyncAllButton() {
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function handleSyncAll() {
    setPending(true);
    const result = await syncAllTrackedPlayers();
    setPending(false);
    router.refresh();
    if (result.ok) {
      const skippedSuffix =
        result.playersSkipped > 0 ? ` ${result.playersSkipped} skipped (already syncing).` : "";
      toast.success(
        `Synced ${result.playersSynced} player(s). ${result.totalMatchesAdded} new match(es) added.${skippedSuffix}`
      );
      if (result.errors.length > 0) {
        toast.error(`${result.errors.length} player(s) failed. See the sync log in Settings.`);
      }
    } else {
      const detail = result.errors?.length
        ? ` ${result.errors.slice(0, 3).join("; ")}${result.errors.length > 3 ? "…" : ""}`
        : "";
      toast.error(`${result.error}${detail}`);
    }
  }

  return (
    <Button
      type="button"
      onClick={handleSyncAll}
      disabled={pending}
      className="mb-1 h-11 w-full rounded-full bg-foreground font-semibold text-background hover:bg-foreground/90"
    >
      <RefreshCw className={cn("size-4", pending && "animate-spin")} aria-hidden />
      {pending ? "Syncing…" : "Sync all"}
    </Button>
  );
}
