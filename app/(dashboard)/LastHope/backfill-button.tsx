"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DatabaseZap } from "lucide-react";
import { backfillLastHopeGames } from "@/app/actions/last-hope";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function BackfillButton({ missing }: { missing: number }) {
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function run() {
    setPending(true);
    const r = await backfillLastHopeGames();
    setPending(false);
    router.refresh();
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(
      `Pulled detail for ${r.processed} game${r.processed === 1 ? "" : "s"}.` +
        (r.remaining > 0 ? ` ${r.remaining} still to go.` : " All caught up.") +
        (r.errors > 0 ? ` ${r.errors} could not be read.` : "")
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={run}
      disabled={pending || missing === 0}
      className="h-11 px-4"
      title="Downloads match detail + timeline from Riot for older games (15 per click)"
    >
      <DatabaseZap className={cn("size-4", pending && "animate-pulse")} aria-hidden />
      {pending ? "Pulling games…" : missing === 0 ? "All games detailed" : `Pull detail (${missing} left)`}
    </Button>
  );
}
