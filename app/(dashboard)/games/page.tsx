import Link from "next/link";
import { getGames } from "@/lib/cached-data";
import {
  friendNames,
  GAME_FILTERS,
  GAMES_PER_PAGE,
  groupByDay,
  MAX_GAMES_SHOWN,
  parseGameCount,
  parseGameFilter,
  type Game,
  type GameFilter,
} from "@/lib/games";
import { championLabel } from "@/lib/champion-names";
import { cn, formatTime } from "@/lib/utils";
import { ChampionIcon, Panel, Segmented } from "@/components/lol";
import { queueShortLabel } from "@/lib/league";

export const dynamic = "force-dynamic";

const RESULT: Record<Game["result"], { label: string; text: string; bar: string }> = {
  win: { label: "Win", text: "text-win", bar: "bg-win" },
  loss: { label: "Loss", text: "text-loss", bar: "bg-loss" },
  remake: { label: "Remake", text: "text-muted-foreground", bar: "bg-input" },
  split: { label: "Split", text: "text-foreground", bar: "bg-input" },
};

const EMPTY: Record<GameFilter, string> = {
  all: "No games yet. Add your friends and sync to fetch ranked matches.",
  solo: "No solo queue games yet.",
  flex: "No flex games yet.",
  together: "You haven’t played a ranked game together yet.",
};

function href(filter: GameFilter, show?: number): string {
  const sp = new URLSearchParams();
  if (filter !== "all") sp.set("show", filter);
  if (show) sp.set("count", String(show));
  const qs = sp.toString();
  return qs ? `/games?${qs}` : "/games";
}

function GameRow({ game }: { game: Game }) {
  const { friends } = game;
  const result = RESULT[game.result];
  const only = friends.length === 1 ? friends[0] : null;
  return (
    <li className="border-b border-border last:border-b-0">
      <Link href={`/matches/${game.id}`} className="flex min-h-16 items-center gap-3.5 rounded-xl py-2 transition-colors hover:bg-surface-2/60 sm:px-2">
        <span aria-hidden className={cn("h-10 w-1.5 shrink-0 rounded-full", result.bar)} />
        {only && <ChampionIcon championId={only.championId} championName={only.championName} />}
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-semibold">
            {friendNames(friends)}
            {only && (
              <span className="font-normal text-muted-foreground">
                {" "}
                on {championLabel(only.championName)}
                {only.opponentChampionName && ` vs ${championLabel(only.opponentChampionName)}`}
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">
            {only
              ? `${only.kills} / ${only.deaths} / ${only.assists}`
              : friends.map((f) => `${championLabel(f.championName)} ${f.kills}/${f.deaths}/${f.assists}`).join(", ")}
          </span>
        </span>
        {!only && (
          <span aria-hidden className="hidden shrink-0 gap-1 md:flex">
            {friends.map((f) => (
              <ChampionIcon key={f.id} championId={f.championId} championName={f.championName} className="size-9" />
            ))}
          </span>
        )}
        <span className="shrink-0 text-right text-sm text-muted-foreground tabular-nums sm:w-40">
          <span className={cn("block text-[15px] font-bold", result.text)}>{result.label}</span>
          {queueShortLabel(game.queueId)} · {Math.round(game.duration / 60)} min
          <span className="hidden sm:inline"> · {formatTime(game.startAt)}</span>
        </span>
      </Link>
    </li>
  );
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; count?: string }>;
}) {
  const params = await searchParams;
  const filter = parseGameFilter(params.show);
  const count = parseGameCount(params.count);
  const { games, hasMore } = await getGames(filter, count);
  const days = groupByDay(games);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(28px,4vw,44px)] leading-[1.06] font-bold tracking-tight">Every game, newest first</h1>
          <p className="mt-2 text-[17px] text-muted-foreground">Games you played together show up once, with everyone in them.</p>
        </div>
        <Segmented
          label="Show"
          options={GAME_FILTERS.map((f) => ({ label: f.label, href: href(f.value), active: f.value === filter }))}
          className="bg-card"
        />
      </header>

      <Panel className="px-4 py-5 sm:px-5">
        {days.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">{EMPTY[filter]}</p>
        ) : (
          days.map((day) => (
            <section key={day.games[0].id} className="mt-7 first:mt-0">
              <h2 className="mb-1 text-xl font-bold tracking-tight sm:px-2">{day.label}</h2>
              <ul>
                {day.games.map((g) => (
                  <GameRow key={g.id} game={g} />
                ))}
              </ul>
            </section>
          ))
        )}
        {hasMore ? (
          <Link
            href={href(filter, count + GAMES_PER_PAGE)}
            scroll={false}
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-surface-2 px-5 font-semibold hover:bg-input sm:mx-2"
          >
            Show older games
          </Link>
        ) : (
          games.length >= MAX_GAMES_SHOWN && (
            <p className="mt-5 text-sm text-muted-foreground sm:px-2">Showing the latest {MAX_GAMES_SHOWN} games.</p>
          )
        )}
      </Panel>
    </div>
  );
}
