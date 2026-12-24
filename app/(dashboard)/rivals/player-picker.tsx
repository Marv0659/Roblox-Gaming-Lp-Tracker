"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { rivalsHref } from "./href";
import { cn } from "@/lib/utils";

interface Option {
  id: string;
  gameName: string;
  tagLine: string;
}

/** Two dropdowns. The choice lives in the address, so a match-up can be shared as a link. */
export function PlayerPicker({ players, a, b, flex }: { players: Option[]; a?: string; b?: string; flex: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (next: { a?: string; b?: string }) =>
    startTransition(() => router.push(rivalsHref({ a, b, flex, ...next }), { scroll: false }));

  const select = (side: "a" | "b", label: string) => {
    const value = side === "a" ? a : b;
    const other = side === "a" ? b : a;
    return (
      <span className="relative min-w-0 flex-1">
        <select
          aria-label={label}
          value={value ?? ""}
          onChange={(e) => go({ [side]: e.target.value })}
          className="h-11 w-full appearance-none truncate rounded-full bg-surface-2 pr-10 pl-4 text-base font-semibold [&>option]:bg-popover [&>option]:text-popover-foreground"
        >
          <option value="" disabled>
            Pick a player
          </option>
          {players.map((p) => (
            <option key={p.id} value={p.id} disabled={p.id === other && p.id !== value}>
              {p.gameName} #{p.tagLine}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-3.5 right-4 size-4" />
      </span>
    );
  };

  return (
    <div aria-busy={pending} className={cn("flex min-w-0 flex-[1_1_320px] items-center gap-2 transition-opacity", pending && "opacity-60")}>
      {select("a", "First player")}
      <span className="shrink-0 text-sm font-semibold text-muted-foreground">vs</span>
      {select("b", "Second player")}
    </div>
  );
}
