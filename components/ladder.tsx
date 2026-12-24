import Link from "next/link";
import type { GameResult } from "@/lib/leaderboard";
import {
  emptyStepNote,
  LADDER_WINDOW_DAYS,
  MAX_NAMES_PER_STEP,
  stepHeights,
  type LadderEntry,
  type LadderStep,
} from "@/lib/ladder";
import { prettyTier } from "@/lib/rank-utils";
import { tierHex, TIER_INK } from "@/lib/tier-colors";
import { cn } from "@/lib/utils";

/** "III · 82", or "412 LP" in Master and above. */
function shortRank(e: LadderEntry): string {
  return prettyTier(e.tier, e.rank).includes(" ") ? `${e.rank} · ${e.leaguePoints}` : `${e.leaguePoints} LP`;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

export function PlayerDot({ name, tier, size = 32 }: { name: string; tier?: string | null; size?: number }) {
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full font-extrabold", !tier && "bg-surface-2 text-foreground")}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.36),
        ...(tier ? { background: tierHex(tier), color: TIER_INK } : {}),
      }}
    >
      {name.slice(0, 2)}
    </span>
  );
}

function ChangeArrow({ change }: { change: number | null }) {
  if (!change) return null;
  return (
    <span className="absolute -right-1 -bottom-1 grid size-[18px] place-items-center rounded-full bg-card">
      <svg width="12" height="12" viewBox="0 0 12 12" className={change > 0 ? "fill-win" : "fill-loss"}>
        <path d={change > 0 ? "M6 2l5 8H1z" : "M6 10L1 2h10z"} />
      </svg>
    </span>
  );
}

/** Ranks as rising steps with the players on them. For wide screens. */
export function LadderStairs({ steps, leaderId }: { steps: LadderStep[]; leaderId?: string }) {
  const heights = stepHeights(steps);
  const all = steps.flatMap((s) => s.entries);
  const tight = steps.length > 6;
  return (
    <div>
      <div className="flex items-end gap-2">
        {steps.map(({ tier, entries }, i) =>
          entries.length === 0 ? (
            <div key={tier} className="min-w-0 flex-1">
              <div
                className="rounded-t-[20px] rounded-b-lg border-2 border-dashed border-border px-3 py-3 text-sm text-muted-foreground"
                style={{ height: heights[i] }}
              >
                <div className="font-semibold">{prettyTier(tier)}</div>
                <p className="mt-1.5">{emptyStepNote(tier, all)}</p>
              </div>
            </div>
          ) : (
            <div key={tier} className="min-w-0 flex-1">
              <div aria-hidden className={cn("mb-3 flex justify-center", tight ? "-space-x-2" : "gap-1.5")}>
                {entries.slice(0, 3).map((e) => (
                  <span
                    key={e.id}
                    className={cn("relative rounded-full", e.id === leaderId && "z-10 mr-1.5 ring-3 ring-foreground ring-offset-3 ring-offset-card")}
                  >
                    <PlayerDot name={e.gameName} tier={tier} size={tight ? 40 : 46} />
                    <ChangeArrow change={e.change} />
                  </span>
                ))}
              </div>
              <div
                className="rounded-t-[20px] rounded-b-lg px-3 py-3 text-sm"
                style={{ height: heights[i], background: tierHex(tier), color: TIER_INK }}
              >
                <div className="font-semibold">{prettyTier(tier)}</div>
                <ul className="mt-1">
                  {entries.slice(0, MAX_NAMES_PER_STEP).map((e) => (
                    <li key={e.id}>
                      <Link href={`/players/${e.id}`} className="flex justify-between gap-1.5 leading-[27px] hover:underline">
                        <span title={e.gameName} className="truncate font-bold">
                          {e.gameName}
                        </span>
                        <span className="shrink-0 font-medium whitespace-nowrap">{shortRank(e)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {entries.length > MAX_NAMES_PER_STEP && (
                  <a href="#standings" className="font-semibold leading-[27px] underline underline-offset-2">
                    +{entries.length - MAX_NAMES_PER_STEP} more
                  </a>
                )}
              </div>
            </div>
          )
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">Arrows show LP won or lost in the last {LADDER_WINDOW_DAYS} days.</p>
    </div>
  );
}

function FormDots({ results }: { results: GameResult[] }) {
  const chrono = [...results].reverse();
  if (chrono.length === 0) return null;
  return (
    <span role="img" aria-label={`Last ${chrono.length} games, oldest to newest: ${chrono.join(" ")}`} className="flex gap-[3px]">
      {chrono.map((r, i) => (
        <span
          key={i}
          className={cn("size-2 rounded-full border-2 border-current", r === "W" && "bg-current", r === "R" && "opacity-35")}
        />
      ))}
    </span>
  );
}

/** The same ladder as stacked blocks, best rank first. For phones, narrow windows and very tall ladders. */
export function LadderStack({ steps, form }: { steps: LadderStep[]; form: Map<string, GameResult[]> }) {
  const used = steps.filter((s) => s.entries.length > 0).reverse();
  return (
    <div>
      <div className="flex flex-col gap-[5px]">
        {used.map(({ tier, entries }, i) => (
          <div
            key={tier}
            className="rounded-[20px] px-3.5 pt-2 pb-1.5"
            style={{ width: `${100 - Math.min(i * 4, 28)}%`, background: tierHex(tier), color: TIER_INK }}
          >
            <div className="text-[13px] font-semibold">{prettyTier(tier)}</div>
            <ul>
              {entries.map((e) => (
                <li key={e.id}>
                  <Link href={`/players/${e.id}`} className="flex min-h-12 items-center gap-3 leading-tight">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold">{e.gameName}</span>
                      <span className="mt-1 flex items-center gap-2 text-[13px] font-medium">
                        <FormDots results={(form.get(e.id) ?? []).slice(0, 5)} />
                        {e.winrate != null && `${Math.round(e.winrate)}% won`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm">
                      <span className="block font-semibold">{shortRank(e)}</span>
                      <span className="mt-0.5 block font-medium">{e.change ? signed(e.change) : <>&nbsp;</>}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">
        A filled dot is a win. Plus and minus is LP over {LADDER_WINDOW_DAYS} days.
      </p>
    </div>
  );
}
