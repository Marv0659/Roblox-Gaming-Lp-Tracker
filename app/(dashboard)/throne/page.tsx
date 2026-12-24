import Link from "next/link";
import { Crown } from "lucide-react";
import { getLeaderboard } from "@/lib/leaderboard";
import { getThrone, reignTime, startCertainty, startDay, throneTime, type Reign } from "@/lib/throne";
import { tierHex } from "@/lib/tier-colors";
import { formatLongDay } from "@/lib/utils";
import { Panel, SectionTitle, Segmented } from "@/components/lol";
import { PlayerDot } from "@/components/ladder";
import { FLEX_QUEUE, SOLO_QUEUE } from "@/lib/league";

export const dynamic = "force-dynamic";
export const metadata = { title: "Throne · Dethrone" };

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3.5">
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        <span className="block text-2xl first-letter:uppercase leading-tight font-bold tracking-tight">{value}</span>
        <span className="mt-1 block text-[15px] break-words">{children}</span>
      </dd>
    </div>
  );
}

const gapText = (gap: number) => (gap === 0 ? "Dead level" : `${gap} LP`);

export default async function ThronePage({ searchParams }: { searchParams: Promise<{ queue?: string }> }) {
  const flex = (await searchParams).queue === FLEX_QUEUE;
  const queue = flex ? FLEX_QUEUE : SOLO_QUEUE;
  const now = new Date();
  const [throne, players] = await Promise.all([getThrone(queue, now), getLeaderboard({ queue })]);

  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.gameName ?? "Someone";
  const { reigns, totals, next, closest } = throne;
  const current = reigns.at(-1);
  const past = reigns.slice(0, -1).map((reign, i) => ({ reign, after: reigns[i + 1] })).reverse();
  const timesUp = reigns.filter((r) => r.playerId === current?.playerId).length;
  const where = flex ? "flex throne" : "throne";

  /** How the current holder got there. */
  function story(reign: Reign, before: Reign | undefined): string {
    if (!before) return `On top since tracking began ${startDay(reign, now)}. Nobody has managed to change that.`;
    if (reign.how === "arrival") return `Turned up ${startDay(reign, now)} already ahead of ${name(before.playerId)}.`;
    return `Knocked ${name(before.playerId)} off ${startDay(reign, now)}.`;
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Panel aria-label="On the throne" className="p-4 sm:p-6">
        <Segmented
          label="Queue"
          className="w-fit"
          options={[
            { label: "Solo / Duo", href: "/throne", active: !flex },
            { label: "Flex", href: `/throne?queue=${FLEX_QUEUE}`, active: flex },
          ]}
        />
        {!current ? (
          <>
            <h1 className="mt-5 text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance">The {where} is empty</h1>
            <p className="mt-2 text-[17px] text-muted-foreground">Play your placements and sync. It is yours for the taking.</p>
          </>
        ) : (
          <>
            <div className="mt-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
              <span className="relative shrink-0">
                <Crown className="absolute -top-6 left-1/2 size-8 -translate-x-1/2 fill-current text-[var(--tier-gold)]" aria-hidden />
                <PlayerDot name={name(current.playerId)} tier={byId.get(current.playerId)?.tier} size={84} />
              </span>
              <div className="min-w-0 max-w-full">
                <h1 className="text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance break-words">
                  <Link href={`/players/${current.playerId}`} className="hover:underline">
                    {name(current.playerId)}
                  </Link>{" "}
                  {past.length === 0 ? `has never left the ${where}` : `is on the ${where}`}
                </h1>
                <p className="mt-2 text-[17px] text-muted-foreground">{story(current, past[0]?.reign)}</p>
              </div>
            </div>
            <dl className="mt-6 grid gap-3 md:grid-cols-3">
              <Stat label="On the throne for" value={reignTime(current)}>
                {past.length === 0 ? "And counting." : timesUp === 1 ? "First time up here." : `Time number ${timesUp} up here.`}
              </Stat>
              <Stat label="Next in line" value={next ? (next.gap === 0 ? "Dead level" : `${next.gap} LP behind`) : "Nobody"}>
                {next ? (
                  <Link href={`/players/${next.playerId}`} className="hover:underline">
                    {name(next.playerId)}
                    {next.gap === 0 && ". A tie is not enough."}
                  </Link>
                ) : (
                  "It is lonely at the top."
                )}
              </Stat>
              <Stat label="Closest anyone got" value={closest ? gapText(closest.gap) : "Nobody tried"}>
                {closest &&
                  (next && closest.gap === next.gap && closest.playerId === next.playerId
                    ? `${name(closest.playerId)}, right now`
                    : `${name(closest.playerId)}, ${formatLongDay(closest.at, now)}`)}
              </Stat>
            </dl>
          </>
        )}
      </Panel>

      {current && (
        <div className="grid items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_340px]">
          <Panel aria-label="Past reigns" className="min-w-0 p-4 sm:p-6">
            <SectionTitle>Past reigns</SectionTitle>
            {past.length === 0 ? (
              <p className="mt-3 text-muted-foreground">
                None. Nobody but {name(current.playerId)} has ever sat here. The rest of you could at least try.
              </p>
            ) : (
              <ol className="mt-2">
                {past.map(({ reign, after }) => (
                  <li key={reign.from.getTime()} className="flex items-start gap-3 border-b border-border py-3.5 last:border-b-0">
                    <PlayerDot name={name(reign.playerId)} tier={byId.get(reign.playerId)?.tier} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <Link href={`/players/${reign.playerId}`} className="min-w-0 truncate text-base font-semibold hover:underline">
                          {name(reign.playerId)}
                        </Link>
                        <span className="font-semibold tabular-nums">{reignTime(reign, after)}</span>
                      </div>
                      <p className="mt-0.5 text-[15px] text-muted-foreground">
                        {reign.how === "start" ? "On top when tracking began" : "On the throne"} {startDay(reign, now)}, gone{" "}
                        {startDay(after, now)}
                      </p>
                      <p className="mt-0.5 text-[15px] break-words">
                        {after.how === "arrival"
                          ? `${name(after.playerId)} turned up with a better rank`
                          : `Knocked off by ${name(after.playerId)}`}
                      </p>
                      {startCertainty(after) === "by" && after.notBefore && (
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                          Some time between {formatLongDay(after.notBefore, now)} and {formatLongDay(after.from, now)}. That is as close as the data gets.
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel aria-label="Total time on the throne" className="min-w-0 p-4 sm:p-6">
            <SectionTitle>Total time on the throne</SectionTitle>
            <ul className="mt-3 flex flex-col gap-4">
              {totals.map((t) => (
                <li key={t.playerId}>
                  <div className="flex items-baseline justify-between gap-3 text-[15px]">
                    <Link href={`/players/${t.playerId}`} className="min-w-0 truncate font-semibold hover:underline">
                      {name(t.playerId)}
                    </Link>
                    <span className="shrink-0 tabular-nums">{throneTime(t.ms)}</span>
                  </div>
                  <div aria-hidden className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(2, (t.ms / Math.max(1, totals[0].ms)) * 100)}%`,
                        background: tierHex(byId.get(t.playerId)?.tier ?? ""),
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    {t.reigns} {t.reigns === 1 ? "reign" : "reigns"}
                  </p>
                </li>
              ))}
              {totals.length === 1 && players.length > 1 && (
                <li className="flex items-baseline justify-between gap-3 text-[15px] text-muted-foreground">
                  <span>Everyone else, combined</span>
                  <span className="shrink-0">0 days</span>
                </li>
              )}
            </ul>
            <p className="mt-5 border-t border-border pt-4 text-[13px] text-muted-foreground">
              A takeover counts from the sync that caught it, so with few syncs the dates are rough. A tie does not move the throne.
            </p>
          </Panel>
        </div>
      )}
    </div>
  );
}
