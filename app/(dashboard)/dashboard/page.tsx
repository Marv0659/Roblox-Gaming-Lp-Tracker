import Link from "next/link";
import { Crown } from "lucide-react";
import {
  currentStreak,
  FLEX_QUEUE,
  getLeaderboard,
  getLeaderboardRegions,
  getRecentFormByPlayer,
  getRecentMatchFeed,
  SOLO_QUEUE,
} from "@/lib/leaderboard";
import {
  closestRace,
  LADDER_WINDOW_DAYS,
  ladderHeadline,
  ladderSteps,
  MAX_STAIRCASE_STEPS,
  withLadderChange,
} from "@/lib/ladder";
import { getBeastestHolder, BEASTEST_TOOLTIP } from "@/lib/beastest";
import { getGlobalChampionTrustLeaderboards } from "@/lib/champion-trust-leaderboard";
import { getTrackedPlayers } from "@/lib/players";
import { getRecentRankEvents, withoutRepeatedPeaks } from "@/lib/rank-events";
import { describeRankEvent } from "@/lib/rank-event-labels";
import { isRemake } from "@/lib/derived-stats";
import { getThrone, reignTime } from "@/lib/throne";
import { cn, formatShortDate } from "@/lib/utils";
import { ChampionIcon, FormStrip, Panel, prettyTier, ResultPill, SectionTitle, Segmented } from "@/components/lol";
import { LadderList, LadderMini, LadderStairs, PlayerDot, signed } from "@/components/ladder";

export const dynamic = "force-dynamic";

function hrefWith(params: { queue: string; region?: string }): string {
  const sp = new URLSearchParams();
  if (params.queue !== SOLO_QUEUE) sp.set("queue", params.queue);
  if (params.region) sp.set("region", params.region);
  const qs = sp.toString();
  return qs ? `/dashboard?${qs}` : "/dashboard";
}

function dayLabel(date: Date): string {
  return formatShortDate(date) === formatShortDate(new Date()) ? "Today" : formatShortDate(date);
}

/** One line in the "Right now" panel. */
function Fact({ label, value, children, tone }: { label: string; value: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-2xl leading-tight font-bold tracking-tight", tone)}>{value}</p>
      <p className="mt-1 text-[15px]">{children}</p>
    </div>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string; queue?: string }>;
}) {
  const params = await searchParams;
  const flex = params.queue === FLEX_QUEUE;
  const queue = flex ? FLEX_QUEUE : SOLO_QUEUE;
  const region = params.region || undefined;

  const [ranked, otherRanked, players, regions, form, recentGames, events, beastest, trust, throne] = await Promise.all([
    getLeaderboard({ region, queue }).then((entries) => withLadderChange(entries, queue)),
    getLeaderboard({ region, queue: flex ? SOLO_QUEUE : FLEX_QUEUE }),
    getTrackedPlayers(),
    getLeaderboardRegions(),
    getRecentFormByPlayer(queue, 10),
    getRecentMatchFeed(6),
    getRecentRankEvents(12),
    getBeastestHolder(),
    getGlobalChampionTrustLeaderboards(),
    getThrone(queue),
  ]);

  const rankedIds = new Set(ranked.map((e) => e.id));
  const unranked = players.filter((p) => !rankedIds.has(p.id) && (!region || p.region === region));
  const steps = ladderSteps(ranked);
  const staircase = steps.length <= MAX_STAIRCASE_STEPS;
  const headline = ladderHeadline(ranked, flex);
  const race = closestRace(ranked);
  const hottest = ranked
    .map((e) => ({ entry: e, streak: currentStreak(form.get(e.id) ?? []) }))
    .filter((x) => x.streak?.kind === "W" && x.streak.count >= 2)
    .sort((a, b) => b.streak!.count - a.streak!.count)[0];
  const fraud = trust.fraudulentComfortPicks[0];
  // The throne is for the whole group, so it has no place on a list filtered by region.
  const reign = region ? undefined : throne.reigns.at(-1);
  const holder = reign && ranked.find((e) => e.id === reign.playerId);
  const rankChanges = withoutRepeatedPeaks(events).slice(0, 6);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Panel aria-label="The ladder" className="p-4 sm:p-6">
        <div className="flex flex-wrap gap-2">
          <Segmented
            label="Queue"
            options={[
              { label: "Solo / Duo", href: hrefWith({ queue: SOLO_QUEUE, region }), active: !flex },
              { label: "Flex", href: hrefWith({ queue: FLEX_QUEUE, region }), active: flex },
            ]}
          />
          {regions.length > 1 && (
            <Segmented
              label="Region"
              options={[
                { label: "All", href: hrefWith({ queue }), active: !region },
                ...regions.map((r) => ({ label: r.toUpperCase(), href: hrefWith({ queue, region: r }), active: region === r })),
              ]}
            />
          )}
        </div>
        <h1 className="mt-5 text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance">{headline.title}</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">{headline.sub}</p>
        {reign && holder && (
          <Link
            href={flex ? `/throne?queue=${FLEX_QUEUE}` : "/throne"}
            className="mt-3 inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-2xl bg-surface-2 px-4 py-2 text-[15px] hover:underline"
          >
            <Crown className="size-5 shrink-0 text-brand" aria-hidden />
            <span className="min-w-0 break-words">
              <span className="font-semibold">{holder.gameName}</span> has held the throne for {reignTime(reign)}
            </span>
          </Link>
        )}

        {steps.length > 0 && (
          <div className="mt-6">
            {staircase && (
              <div className="hidden md:block">
                <LadderStairs steps={steps} leaderId={ranked[0]?.id} />
              </div>
            )}
            <div className={cn(staircase && "md:hidden")}>
              <LadderMini steps={steps} />
            </div>
            <div className="md:hidden">
              <LadderList steps={steps} form={form} />
            </div>
          </div>
        )}

        {players.length === 0 ? (
          <p className="mt-6">
            <Link href="/players#add" className="font-semibold underline underline-offset-2">
              Add your first player
            </Link>
          </p>
        ) : (
          unranked.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-surface-2 px-4 py-2.5">
              <span className="font-semibold">Unranked in {flex ? "flex" : "solo"}</span>
              {unranked.map((p) => {
                const other = otherRanked.find((o) => o.id === p.id);
                return (
                  <Link key={p.id} href={`/players/${p.id}`} className="flex min-h-9 items-center gap-2.5 hover:underline">
                    <PlayerDot name={p.gameName} tier={other?.tier} />
                    {p.gameName}
                    {other && (
                      <span className="text-muted-foreground">
                        {prettyTier(other.tier, other.rank)} in {flex ? "solo" : "flex"}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )
        )}
      </Panel>

      <div className="grid items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_340px]">
        <Panel
          id="standings"
          aria-label="Standings"
          className={cn("min-w-0 scroll-mt-4 p-6", ranked.length === 0 ? "hidden" : "hidden md:block")}
        >
          <SectionTitle>Standings</SectionTitle>
          <table className="mt-2 w-full text-left text-[15px]">
            <thead>
              <tr className="border-b border-border text-[13px] text-muted-foreground [&>th]:px-2.5 [&>th]:py-1.5 [&>th]:font-normal">
                <th scope="col">#</th>
                <th scope="col">Player</th>
                <th scope="col">Rank</th>
                <th scope="col" className="text-right">
                  {LADDER_WINDOW_DAYS} days
                </th>
                <th scope="col">Last 5</th>
                <th scope="col" className="text-right">
                  Won
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((e, i) => (
                <tr key={e.id} className="border-b border-border last:border-b-0 [&>*]:px-2.5 [&>*]:py-2.5">
                  <td className={cn("font-bold tabular-nums", i > 0 && "text-muted-foreground")}>{i + 1}</td>
                  <th scope="row" className="max-w-0 min-w-[190px] font-semibold">
                    <Link href={`/players/${e.id}`} className="flex items-center gap-3 hover:underline">
                      <PlayerDot name={e.gameName} tier={e.tier} />
                      <span className="truncate">{e.gameName}</span>
                      {beastest?.id === e.id && (
                        <span title={BEASTEST_TOOLTIP} className="shrink-0 rounded-md bg-brand/15 px-1.5 py-0.5 text-[11px] font-bold text-brand">
                          Beastest
                        </span>
                      )}
                    </Link>
                  </th>
                  <td className="whitespace-nowrap tabular-nums">
                    {prettyTier(e.tier, e.rank)} · {e.leaguePoints}
                  </td>
                  <td
                    className={cn(
                      "text-right tabular-nums",
                      !e.change ? "text-muted-foreground" : e.change > 0 ? "font-bold text-win" : "font-bold text-loss"
                    )}
                  >
                    {e.change == null ? "—" : signed(e.change)}
                  </td>
                  <td>
                    <FormStrip results={(form.get(e.id) ?? []).slice(0, 5)} />
                  </td>
                  <td className="text-right tabular-nums" title={`${e.wins} wins, ${e.losses} losses`}>
                    {e.winrate != null ? `${e.winrate.toFixed(1)}%` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <div className="grid min-w-0 items-start gap-4 md:max-[1100px]:grid-cols-2">
          <Panel aria-label="Right now" className="p-6">
            {race && (
              <Fact label={`Closest race in ${flex ? "flex" : "solo"}`} value={race.gap === 0 ? "Dead level" : `${race.gap} LP apart`}>
                {race.ahead.gameName} and {race.behind.gameName}
              </Fact>
            )}
            <Fact label="On fire" value={hottest ? `${hottest.streak!.count} wins in a row` : "Nobody"} tone={hottest ? "text-win" : undefined}>
              {hottest ? (
                <Link href={`/players/${hottest.entry.id}`} className="hover:underline">
                  {hottest.entry.gameName}
                </Link>
              ) : (
                "Win two in a row to show up here."
              )}
            </Fact>
            <Fact
              label="Fraud watch"
              value={fraud ? `${fraud.championName}, ${Math.round(fraud.winrate)}% won` : "No frauds"}
              tone={fraud ? "text-loss" : undefined}
            >
              {fraud ? (
                <Link href="/champion-trust" className="hover:underline">
                  {fraud.gameName}, over {fraud.games} games
                </Link>
              ) : (
                "Everyone’s comfort picks are holding up."
              )}
            </Fact>
          </Panel>

          <Panel aria-label="Rank changes" className="p-6">
            <SectionTitle>Rank changes</SectionTitle>
            {rankChanges.length === 0 ? (
              <p className="mt-3 text-muted-foreground">No rank changes yet.</p>
            ) : (
              <ul className="mt-2">
                {rankChanges.map((e) => {
                  const c = describeRankEvent(e);
                  return (
                    <li key={e.id}>
                      <Link href={`/players/${e.trackedPlayerId}`} className="flex items-center gap-3 py-2.5">
                        <PlayerDot name={e.gameName ?? "?"} tier={e.tierAfter} size={38} />
                        <span className="min-w-0 text-[15px] leading-snug">
                          <span className="font-semibold">{e.gameName}</span> {c.text}
                          <span
                            className={cn(
                              "block text-sm",
                              c.tone === "down" ? "text-loss" : "text-win"
                            )}
                          >
                            {dayLabel(e.createdAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel aria-label="Latest games" className="p-6 md:max-[1100px]:col-span-2">
            <div className="flex items-baseline justify-between gap-3">
              <SectionTitle>Latest games</SectionTitle>
              <Link href="/games" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
                See all
              </Link>
            </div>
            {recentGames.length === 0 ? (
              <p className="mt-3 text-muted-foreground">No games yet. Sync to fetch ranked matches.</p>
            ) : (
              <ul className="mt-2">
                {recentGames.map((g) => (
                  <li key={`${g.matchDbId}-${g.trackedPlayerId}`}>
                    <Link href={`/matches/${g.matchDbId}`} className="flex items-center gap-3 py-2">
                      <ChampionIcon championId={g.championId} championName={g.championName} />
                      <span className="min-w-0 flex-1 text-[15px] leading-snug">
                        <span className="block truncate font-semibold">{g.gameName}</span>
                        <span className="block text-sm text-muted-foreground">
                          {g.kills} / {g.deaths} / {g.assists} · {g.queueId === 440 ? "Flex" : "Solo"} · {dayLabel(g.gameStartAt)}
                        </span>
                      </span>
                      <ResultPill win={g.win} remake={isRemake(g)} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
