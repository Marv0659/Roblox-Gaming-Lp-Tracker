import Link from "next/link";
import { FormStrip } from "@/components/lol";
import type { GameResult } from "@/lib/leaderboard";
import {
  emptyStepNote,
  groupByTier,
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

export function PlayerDot({
  name,
  tier,
  size = 32,
  className,
}: {
  name: string;
  tier?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full font-extrabold", !tier && "bg-surface-2 text-foreground", className)}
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

/** Ranks as rising steps with the players on them. Below 1,100px the steps only have room for names. */
export function LadderStairs({ steps, leaderId }: { steps: LadderStep[]; leaderId?: string }) {
  const heights = stepHeights(steps);
  const all = steps.flatMap((s) => s.entries);
  return (
    <div>
      <div className="flex items-end gap-2">
        {steps.map(({ tier, label, entries }, i) =>
          entries.length === 0 ? (
            <div key={tier} className="min-w-0 flex-1">
              <div
                className="rounded-t-[20px] rounded-b-lg border-2 border-dashed border-border px-3 py-3 text-sm text-muted-foreground"
                style={{ height: heights[i] }}
              >
                <div className="font-semibold">{label}</div>
                <p className="mt-1.5">{emptyStepNote(tier, all)}</p>
              </div>
            </div>
          ) : (
            <div key={tier} className="min-w-0 flex-1">
              <div aria-hidden className={cn(
                  "mb-3 flex justify-center -space-x-1",
                  steps.length <= 6 && "min-[1101px]:gap-1.5 min-[1101px]:space-x-0"
                )}>
                {entries.slice(0, 3).map((e) => (
                  <span
                    key={e.id}
                    className={cn("relative rounded-full ring-2 ring-card", e.id === leaderId && "z-10 mr-1.5 ring-3 ring-foreground ring-offset-3 ring-offset-card")}
                  >
                    <PlayerDot
                      name={e.gameName}
                      tier={e.tier}
                      size={34}
                      className={cn(steps.length <= 6 && "min-[1101px]:size-[42px]! min-[1101px]:text-[15px]!")}
                    />
                    <ChangeArrow change={e.change} />
                  </span>
                ))}
              </div>
              <div
                className="flex flex-col overflow-hidden rounded-t-[20px] rounded-b-lg text-sm"
                style={{ height: heights[i], color: TIER_INK }}
              >
                {/* One layer per tier; only the shared top step can have more than one. */}
                {groupByTier(entries.slice(0, MAX_NAMES_PER_STEP)).map((group, g, groups) => (
                  <div
                    key={group.tier}
                    className={cn("px-2.5 min-[1101px]:px-3", g === 0 ? "pt-3" : "pt-2", g === groups.length - 1 ? "flex-1 pb-3" : "pb-2")}
                    style={{ background: tierHex(group.tier) }}
                  >
                    <div className="truncate font-semibold">{prettyTier(group.tier)}</div>
                    <ul className="mt-1">
                      {group.entries.map((e) => (
                        <li key={e.id}>
                          <Link href={`/players/${e.id}`} className="flex justify-between gap-1.5 text-[13px] leading-[27px] hover:underline min-[1101px]:text-sm">
                            <span title={e.gameName} className="truncate font-bold">
                              {e.gameName}
                            </span>
                            <span className="hidden shrink-0 font-medium whitespace-nowrap min-[1101px]:inline">{shortRank(e)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {g === groups.length - 1 && entries.length > MAX_NAMES_PER_STEP && (
                      <a href="#standings" className="font-semibold leading-[27px] underline underline-offset-2">
                        +{entries.length - MAX_NAMES_PER_STEP} more
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">Arrows show LP won or lost in the last {LADDER_WINDOW_DAYS} days.</p>
    </div>
  );
}

/** The step's colour, or a layer per tier, sized by how many are on each. */
function stepBackground(entries: LadderEntry[]): string {
  let from = 0;
  const layers = groupByTier(entries).map((g) => {
    const to = from + (g.entries.length / entries.length) * 100;
    const layer = `${tierHex(g.tier)} ${from}% ${to}%`;
    from = to;
    return layer;
  });
  return `linear-gradient(${layers.join(", ")})`;
}

/** Small staircase without names: how many of you are on each rank. */
export function LadderMini({ steps }: { steps: LadderStep[] }) {
  const last = steps.length - 1;
  return (
    <ul aria-label="Players per rank" className="flex items-end gap-1">
      {steps.map(({ tier, label, entries }, i) => (
        <li key={tier} className="min-w-0 flex-1 text-center">
          <span
            className={cn(
              "flex items-end justify-center rounded-t-xl rounded-b-sm pb-1 text-lg leading-none font-extrabold",
              entries.length === 0 && "border-2 border-dashed border-border"
            )}
            style={{
              height: 30 + Math.round((i / Math.max(1, last)) * 62),
              ...(entries.length > 0 ? { background: stepBackground(entries), color: TIER_INK } : {}),
            }}
          >
            {entries.length > 0 ? entries.length : <span className="sr-only">0</span>}
          </span>
          <span className={cn("mt-1 block truncate text-[11px] text-muted-foreground", steps.length > 7 && "sr-only")}>
            {label}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Everyone grouped by rank, best first. The phone version of the standings. */
export function LadderList({ steps, form }: { steps: LadderStep[]; form: Map<string, GameResult[]> }) {
  const used = [...steps].reverse().flatMap((s) => groupByTier(s.entries));
  return (
    <div>
      {used.map(({ tier, entries }) => (
        <section key={tier} className="mt-5">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <span aria-hidden className="size-3 rounded" style={{ background: tierHex(tier) }} />
            {prettyTier(tier)}
          </h2>
          <ul>
            {entries.map((e) => {
              const results = (form.get(e.id) ?? []).slice(0, 5);
              return (
                <li key={e.id} className="border-b border-border last:border-b-0">
                  <Link href={`/players/${e.id}`} className="flex min-h-15 items-center gap-3 py-2">
                    <PlayerDot name={e.gameName} tier={tier} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base leading-snug font-semibold">{e.gameName}</span>
                      <span className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
                        {results.length > 0 && <FormStrip results={results} variant="bars" />}
                        {e.winrate != null && `${Math.round(e.winrate)}% won`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-base leading-snug font-semibold">{shortRank(e)}</span>
                      <span
                        className={cn(
                          "mt-0.5 block text-[13px] font-semibold",
                          !e.change ? "text-muted-foreground" : e.change > 0 ? "text-win" : "text-loss"
                        )}
                      >
                        {e.change ? `${signed(e.change)} LP` : <>&nbsp;</>}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="mt-3 text-[13px] text-muted-foreground">Last five games, and LP won or lost in {LADDER_WINDOW_DAYS} days.</p>
    </div>
  );
}
