import Link from "next/link";
import { championLabel } from "@/lib/champion-names";
import { getLeaderboard } from "@/lib/leaderboard";
import {
  clock,
  deadTime,
  getGreyScreen,
  GREY_PERIODS,
  greyFacts,
  MIN_GAMES_PER_GAME,
  perGameRanking,
  readGreyPeriod,
  type GreyPeriod,
  type GreyPlayer,
} from "@/lib/grey-screen";
import { FLEX_QUEUE, SOLO_QUEUE } from "@/lib/league";
import { getTrackedPlayers } from "@/lib/players";
import { formatLongDay } from "@/lib/utils";
import { ChampionIcon, Panel, SectionTitle, Segmented } from "@/components/lol";
import { PlayerDot } from "@/components/ladder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Grey screen · Dethrone" };

function hrefFor(flex: boolean, period: GreyPeriod): string {
  const query = new URLSearchParams();
  if (flex) query.set("queue", FLEX_QUEUE);
  if (period !== readGreyPeriod(undefined)) query.set("period", period.value);
  return query.size > 0 ? `/grey-screen?${query}` : "/grey-screen";
}

function Stat({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface-2 px-4 py-3.5">
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        <span className="block text-2xl leading-tight font-bold tracking-tight tabular-nums">{value}</span>
        <span className="mt-1 block text-[15px] break-words">{children}</span>
      </dd>
    </div>
  );
}

const gamesIncluded = (p: { counted: number; games: number }) =>
  p.counted === p.games ? `${p.games} ${p.games === 1 ? "game" : "games"}, all counted` : `${p.counted} of ${p.games} games counted`;

export default async function GreyScreenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const flex = params.queue === FLEX_QUEUE;
  const queue = flex ? FLEX_QUEUE : SOLO_QUEUE;
  const period = readGreyPeriod(params.period);
  const now = new Date();
  const [screen, tracked, ranked] = await Promise.all([
    getGreyScreen(queue, period, now),
    getTrackedPlayers(),
    getLeaderboard({ queue }),
  ]);

  const names = new Map(tracked.map((p) => [p.id, p.gameName]));
  const tiers = new Map(ranked.map((p) => [p.id, p.tier]));
  const name = (id: string) => names.get(id) ?? "Someone";
  const profile = (id: string) => (
    <Link href={`/players/${id}`} className="hover:underline">
      {name(id)}
    </Link>
  );

  const { worst } = screen;
  const top = screen.dead > 0 ? screen.players[0] : null;
  const perGame = perGameRanking(screen.players);
  const facts = greyFacts(screen, name);
  const missing = screen.games - screen.counted;
  const queueName = flex ? "flex" : "solo";

  const row = (p: GreyPlayer) => (
    <li key={p.playerId} className="flex items-start gap-3 border-b border-border py-3.5 last:border-b-0">
      <PlayerDot name={name(p.playerId)} tier={tiers.get(p.playerId)} size={38} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-4">
          <Link href={`/players/${p.playerId}`} className="min-w-0 truncate text-base font-semibold hover:underline">
            {name(p.playerId)}
          </Link>
          <span className="shrink-0 font-semibold tabular-nums">{p.counted > 0 ? deadTime(p.dead) : "No numbers"}</span>
        </div>
        {p.counted > 0 && (
          <div aria-hidden className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-muted-foreground" style={{ width: `${(p.dead / Math.max(1, screen.players[0].dead)) * 100}%` }} />
          </div>
        )}
        <p className="mt-1 flex flex-wrap justify-between gap-x-4 text-[13px] text-muted-foreground tabular-nums">
          <span>{gamesIncluded(p)}</span>
          {p.worst && p.worst.timeSpentDead > 0 && (
            <Link href={`/matches/${p.worst.matchId}`} className="hover:underline">
              Worst game {clock(p.worst.timeSpentDead)}
            </Link>
          )}
        </p>
      </div>
    </li>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Panel aria-label="Most time dead" className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Queue"
            options={[
              { label: "Solo / Duo", href: hrefFor(false, period), active: !flex },
              { label: "Flex", href: hrefFor(true, period), active: flex },
            ]}
          />
          <Segmented
            label="Period"
            options={GREY_PERIODS.map((p) => ({ label: p.label, href: hrefFor(flex, p), active: p === period }))}
          />
        </div>
        {!top ? (
          <>
            <h1 className="mt-5 text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance">
              {screen.counted > 0 ? "Nobody has died. Sure." : "No grey screens here"}
            </h1>
            <p className="mt-2 text-[17px] text-muted-foreground">
              {screen.games === 0
                ? `Nobody played ${queueName} ${period.phrase}. That is one way to stay alive.`
                : screen.counted === 0
                  ? "These games were saved before time spent dead was, so there is nothing to count yet."
                  : `Not one second dead in ${queueName} ${period.phrase}.`}
            </p>
          </>
        ) : (
          <>
            <div className="mt-6 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
              <PlayerDot name={name(top.playerId)} tier={tiers.get(top.playerId)} size={84} className="grayscale" />
              <div className="min-w-0 max-w-full">
                <h1 className="text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">
                  {profile(top.playerId)} has watched {deadTime(top.dead)} of grey screen
                </h1>
                <p className="mt-2 text-[17px] text-muted-foreground">
                  Time spent dead in {queueName} {period.phrase}. {gamesIncluded(top)}.
                </p>
              </div>
            </div>
            <dl className="mt-6 grid gap-3 md:grid-cols-3">
              <Stat label="Most per game" value={perGame.length > 0 ? clock(perGame[0].perGame) : "Too early"}>
                {perGame.length > 0 ? profile(perGame[0].playerId) : `It takes ${MIN_GAMES_PER_GAME} games to judge anyone.`}
              </Stat>
              <Stat label="Worst single game" value={worst ? clock(worst.timeSpentDead) : "None"}>
                {worst && (
                  <>
                    {name(worst.playerId)},{" "}
                    <Link href={`/matches/${worst.matchId}`} className="underline underline-offset-4">
                      {formatLongDay(worst.playedAt, now)}
                    </Link>
                  </>
                )}
              </Stat>
              <Stat label="All of you together" value={deadTime(screen.dead)}>
                Everyone’s time added up
              </Stat>
            </dl>
          </>
        )}
      </Panel>

      {screen.games > 0 && (
        <div className="grid items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_400px]">
          <Panel aria-label="Total time dead" className="min-w-0 p-4 sm:p-6">
            <SectionTitle>Total time dead</SectionTitle>
            <ol className="mt-2">{screen.players.map(row)}</ol>
            <p className="mt-3 border-t border-border pt-4 text-[13px] text-muted-foreground">
              Remakes are left out. A game you played together counts once for each of you.
              {missing > 0 &&
                ` ${missing} of ${screen.games} games here were saved without a time dead, so they are not counted. Someone with few games counted may look better than they are.`}
            </p>
          </Panel>

          {screen.counted > 0 && (
            <div className="grid min-w-0 gap-4">
              <Panel aria-label="Dead per game" className="min-w-0 p-4 sm:p-6">
                <SectionTitle>Dead per game</SectionTitle>
                {perGame.length === 0 ? (
                  <p className="mt-2 text-muted-foreground">Nobody has {MIN_GAMES_PER_GAME} counted games yet. Keep dying.</p>
                ) : (
                  <>
                    <ol className="mt-2">
                      {perGame.map((p) => (
                        <li key={p.playerId} className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 text-[15px]">
                          <span className="min-w-0 truncate font-semibold">{profile(p.playerId)}</span>
                          <span className="shrink-0 tabular-nums">
                            {p.share != null && <span className="mr-3 text-muted-foreground">{Math.round(p.share * 100)}% of the game</span>}
                            <span className="font-semibold">{clock(p.perGame)}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                    <p className="mt-3 text-[13px] text-muted-foreground">
                      Minutes and seconds on average. Under {MIN_GAMES_PER_GAME} counted games is too few to be on this list.
                    </p>
                  </>
                )}
              </Panel>
              {(facts.length > 0 || worst) && (
                <Panel aria-label="While you were dead" className="min-w-0 p-4 sm:p-6">
                  <SectionTitle>While you were dead</SectionTitle>
                  <ul className="mt-1">
                    {worst && worst.timeSpentDead > 0 && (
                      <li className="flex items-start gap-3 border-b border-border py-3 text-[15px] last:border-b-0">
                        <ChampionIcon championId={worst.championId} championName={worst.championName} />
                        <span className="min-w-0 break-words">
                          {name(worst.playerId)} spent {clock(worst.timeSpentDead)} of a {clock(worst.gameDuration)} game dead
                          {worst.championName && ` as ${championLabel(worst.championName)}`}.{" "}
                          {worst.win ? "And still got carried to a win." : "And yes, it was a loss."}
                        </span>
                      </li>
                    )}
                    {facts.map((f) => (
                      <li key={f} className="border-b border-border py-3 text-[15px] break-words last:border-b-0">
                        {f}
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
