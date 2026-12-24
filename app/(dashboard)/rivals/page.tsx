import Link from "next/link";
import { ChampionIcon, FormStrip, Panel, SectionTitle, Segmented } from "@/components/lol";
import { PlayerDot } from "@/components/ladder";
import { getLeaderboard } from "@/lib/leaderboard";
import { getTrackedPlayers } from "@/lib/players";
import { lpDiff, prettyTier } from "@/lib/rank-utils";
import {
  compareStats,
  currentRank,
  getRivals,
  lpTrack,
  LP_GAP_DAYS,
  MIN_SMALL_SAMPLE,
  MIN_STAT_GAMES,
  nearestRivals,
  readRivalParams,
  rivalVerdict,
  sharedChampions,
  STAT_GAMES,
  suggestedMatchup,
  togetherStats,
  type LpTrack,
  type Rival,
  type Side,
  type StatComparison,
} from "@/lib/rivals";
import { APP_LOCALE, cn, formatShortDate } from "@/lib/utils";
import { rivalsHref } from "./href";
import { LpRaceChart } from "./lp-race-chart";
import { PlayerPicker } from "./player-picker";
import { SideMark } from "./sides";
import { FLEX_QUEUE, SOLO_QUEUE } from "@/lib/league";

export const dynamic = "force-dynamic";

const MAX_CHAMPIONS = 8;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Name({ rival, side }: { rival: Rival; side: Side }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", side === "b" && "flex-row-reverse")}>
      <SideMark side={side} />
      <span className="truncate font-semibold">{rival.gameName}</span>
    </span>
  );
}

function RankCard({ rival, side }: { rival: Rival; side: Side }) {
  const rank = currentRank(rival);
  return (
    <Link
      href={`/players/${rival.id}`}
      className={cn("group flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-surface-2 px-3 py-3.5 sm:flex-col sm:gap-3 sm:items-start sm:justify-start sm:p-5", side === "b" && "sm:items-end sm:text-right")}
    >
      <span className={cn("flex min-w-0 items-center gap-2 sm:w-full sm:gap-2.5", side === "b" && "sm:flex-row-reverse")}>
        <PlayerDot name={rival.gameName} tier={rank?.tier} size={38} className={cn(!rank && "bg-card")} />
        <span className="line-clamp-2 min-w-0 text-[13px] leading-tight font-bold [overflow-wrap:anywhere] group-hover:underline sm:text-xl">{rival.gameName}</span>
      </span>
      {rank ? (
        <span className="shrink-0 text-right sm:[text-align:inherit]">
          <span className="block leading-tight font-bold sm:text-2xl">{prettyTier(rank.tier, rank.rank)}</span>
          <span className="block text-[15px] text-muted-foreground tabular-nums">{rank.leaguePoints} LP</span>
        </span>
      ) : (
        <span className="shrink-0 font-bold text-muted-foreground sm:text-2xl">Unranked</span>
      )}
    </Link>
  );
}

function readings(name: string, track: LpTrack): string {
  if (track.points.length === 0) return `${name} has none`;
  return `${name} has ${track.points.length}, the first from ${formatShortDate(new Date(track.points[0].t))}`;
}

function LpPanel({ a, b }: { a: Rival; b: Rival }) {
  const tracks = { a: lpTrack(a.snapshots), b: lpTrack(b.snapshots) };
  const enough = Math.max(tracks.a.points.length, tracks.b.points.length) >= 2;
  const holes = tracks.a.holes.length + tracks.b.holes.length > 0;
  return (
    <Panel aria-label="LP over time" className="p-5 sm:p-6">
      <SectionTitle>LP over time</SectionTitle>
      {enough ? (
        <>
          <div className="mt-2 mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {([["a", a], ["b", b]] as const).map(([side, r]) => (
              <span key={side} className="flex min-w-0 items-center gap-2">
                <SideMark side={side} />
                <span className="truncate">{r.gameName}</span>
              </span>
            ))}
          </div>
          <LpRaceChart a={{ name: a.gameName, track: tracks.a }} b={{ name: b.gameName, track: tracks.b }} />
          <p className="mt-3 text-sm text-muted-foreground">
            Each mark is a rank we saved: {readings(a.gameName, tracks.a)}; {readings(b.gameName, tracks.b)}.
            {holes && ` Dashed means nothing was saved for over ${LP_GAP_DAYS} days, so what happened there is anyone’s guess.`}
          </p>
        </>
      ) : (
        <p className="mt-2 text-muted-foreground">Not enough saved ranks to draw a line yet.</p>
      )}
    </Panel>
  );
}

function roleNote({ roles, sameRole }: StatComparison, a: Rival, b: Rival): string | null {
  if (sameRole) return null;
  const part = (r: Rival, role: string | null) => (role ? `${r.gameName} mostly plays ${role}` : `${r.gameName} has no main role`);
  return `CS, damage and vision depend on the role, so they don’t count here: ${part(a, roles.a)}, ${part(b, roles.b)}.`;
}

function StatsPanel({ a, b, stats }: { a: Rival; b: Rival; stats: StatComparison }) {
  const fewest = Math.min(a.games.length, b.games.length);
  const note = fewest >= MIN_STAT_GAMES ? roleNote(stats, a, b) : null;
  const games = (r: Rival) => Math.min(r.games.length, STAT_GAMES);
  return (
    <Panel aria-label="Side by side" className="p-5 sm:p-6">
      <SectionTitle>Side by side</SectionTitle>
      <table className="mt-2 w-full table-fixed text-[15px] tabular-nums">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="w-[33%] py-2 text-left"><Name rival={a} side="a" /></th>
            <th scope="col"><span className="sr-only">Stat</span></th>
            <th scope="col" className="w-[33%] py-2 text-right"><Name rival={b} side="b" /></th>
          </tr>
        </thead>
        <tbody>
          {stats.rows.map((r) => {
            const cell = (side: Side) => (
              <td className={cn("py-2.5", side === "b" && "text-right", r.leader === side ? "text-lg font-bold" : "text-muted-foreground")}>
                <span className={cn("inline-flex items-center gap-2", side === "b" && "flex-row-reverse")}>
                  {r[side]}
                  {r.leader === side && <><SideMark side={side} /><span className="sr-only">leads</span></>}
                </span>
              </td>
            );
            return (
              <tr key={r.key} className="border-b border-border last:border-b-0">
                {cell("a")}
                <th scope="row" className="text-center text-sm font-normal text-muted-foreground">{r.label}</th>
                {cell("b")}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-4 flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-muted-foreground">Last 10, newest on the right</h3>
        {([["a", a], ["b", b]] as const).map(([side, r]) => (
          <div key={side} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
            <span className="flex min-w-0 items-center gap-2">
              <SideMark side={side} />
              <span className="truncate font-semibold">{r.gameName}</span>
            </span>
            {r.games.length > 0 ? (
              <FormStrip results={r.games.slice(0, 10).map((g) => (g.win ? "W" : "L"))} />
            ) : (
              <span className="text-sm text-muted-foreground">No games saved</span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        KDA and the numbers per minute cover the latest {STAT_GAMES} games at most: {games(a)} for {a.gameName}, {games(b)} for {b.gameName}. Remakes are left out.
        {fewest < MIN_STAT_GAMES && ` Under ${MIN_STAT_GAMES} games each is too few to name a winner.`}
        {note && ` ${note}`}
      </p>
    </Panel>
  );
}

function ChampionsPanel({ a, b }: { a: Rival; b: Rival }) {
  const all = sharedChampions(a, b);
  const shown = all.slice(0, MAX_CHAMPIONS);
  return (
    <Panel aria-label="Champions you both play" className="p-5 sm:p-6">
      <SectionTitle>Same champion, who’s better?</SectionTitle>
      {shown.length === 0 ? (
        <p className="mt-2 text-muted-foreground">No champion in common. At least nobody is stealing picks.</p>
      ) : (
        <>
          <ul className="mt-2">
            {shown.map((c) => {
              const side = (s: Side) => (
                <span className={cn("min-w-0 flex-1 tabular-nums", s === "b" && "text-right")}>
                  <span className={cn("flex items-center gap-2", s === "b" && "flex-row-reverse", c.leader === s ? "text-lg font-bold" : "text-muted-foreground")}>
                    {c[s].winrate}%{c.leader === s && <SideMark side={s} />}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">{plural(c[s].games, "game")}</span>
                </span>
              );
              return (
                <li key={c.championName} className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
                  {side("a")}
                  <span className="flex w-32 shrink-0 flex-col items-center text-center sm:w-52">
                    <ChampionIcon championId={c.championId} championName={c.championName} />
                    <span className="mt-1 text-sm font-semibold">{c.championName}</span>
                    <span className="text-[13px] text-muted-foreground">
                      {c.leader === null ? "Too few games" : c.leader === "level" ? "Level" : `${c.leader === "a" ? a.gameName : b.gameName} wins more`}
                    </span>
                  </span>
                  {side("b")}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            Games won on each champion, over all saved games in this queue. It takes {MIN_SMALL_SAMPLE} games each to name a winner.
            {all.length > shown.length && ` ${all.length - shown.length} more in common.`}
          </p>
        </>
      )}
    </Panel>
  );
}

function TogetherPanel({ a, b }: { a: Rival; b: Rival }) {
  const t = togetherStats(a, b);
  const apart = ([["a", a], ["b", b]] as const).filter(([side]) => t.apart[side] != null);
  return (
    <Panel aria-label="On the same team" className="p-5 sm:p-6">
      <SectionTitle>On the same team</SectionTitle>
      {t.games === 0 ? (
        <p className="mt-2 text-muted-foreground">No saved games together in this queue. Scared of being compared?</p>
      ) : (
        <>
          <p className="mt-2 text-2xl leading-tight font-bold tracking-tight">
            {t.enough ? `${t.winrate}% won together` : `${plural(t.games, "game")} together`}
          </p>
          <p className="mt-1 text-muted-foreground">
            {t.wins} won and {t.games - t.wins} lost.{!t.enough && " Too few to say if you’re good for each other."}
          </p>
          {t.enough && (
            <dl className="mt-3">
              {apart.map(([side, r]) => (
                <div key={side} className="flex justify-between gap-4 border-t border-border py-2.5 text-[15px]">
                  <dt className="min-w-0 truncate">{r.gameName} without {(side === "a" ? b : a).gameName}</dt>
                  <dd className="shrink-0 font-semibold tabular-nums">{t.apart[side]}% won</dd>
                </div>
              ))}
              {([["a", a], ["b", b]] as const).map(([side, r]) => (
                <div key={`kda-${side}`} className="flex justify-between gap-4 border-t border-border py-2.5 text-[15px]">
                  <dt className="min-w-0 truncate">{r.gameName} had the better KDA</dt>
                  <dd className="shrink-0 font-semibold tabular-nums">{t.betterKda[side]} of {t.games}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </Panel>
  );
}

/** The verdict for the top panel, and the panels below it. */
function buildComparison({ a, b, flex }: { a: Rival; b: Rival; flex: boolean }) {
  const stats = compareStats(a, b);
  const verdict = rivalVerdict(a, b, stats, flex);
  const [rankA, rankB] = [currentRank(a), currentRank(b)];
  const gap = rankA && rankB ? Math.abs(lpDiff(rankA, rankB)) : null;
  return {
    top: (
      <>
        <h1 className="mt-5 text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">{verdict.title}</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">{verdict.sub}</p>
        <div className="mt-6 grid gap-2 sm:grid-cols-2 sm:gap-4">
          <RankCard rival={a} side="a" />
          <RankCard rival={b} side="b" />
        </div>
        {gap != null && (
          <p className="mt-3 text-center font-semibold">{gap === 0 ? "Not a single LP between you" : `${gap} LP between you`}</p>
        )}
      </>
    ),
    panels: (
      <div className="grid items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_440px]">
        <div className="grid min-w-0 gap-4">
          <LpPanel a={a} b={b} />
          <StatsPanel a={a} b={b} stats={stats} />
        </div>
        <div className="grid min-w-0 gap-4">
          <ChampionsPanel a={a} b={b} />
          <TogetherPanel a={a} b={b} />
        </div>
      </div>
    ),
  };
}

function MatchupLink({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} className="block min-w-0 rounded-2xl bg-surface-2 px-4 py-3.5 hover:bg-input/50">
      <span className="block text-lg leading-snug font-bold [overflow-wrap:anywhere]">{title}</span>
      <span className="block text-[15px] text-muted-foreground">{sub}</span>
    </Link>
  );
}

const apartText = (gap: number) => (gap === 0 ? "Dead level" : `${gap} LP apart`);

export default async function RivalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [raw, players] = await Promise.all([searchParams, getTrackedPlayers()]);
  const { a, b, same, flex } = readRivalParams(raw, new Set(players.map((p) => p.id)));
  const queueType = flex ? FLEX_QUEUE : SOLO_QUEUE;
  const idA = a.status === "ok" ? a.id : undefined;
  // The same player twice counts as one pick, so the second dropdown is free again.
  const idB = b.status === "ok" && !same ? b.id : undefined;
  const options = players
    .map(({ id, gameName, tagLine }) => ({ id, gameName, tagLine }))
    .sort((x, y) => x.gameName.localeCompare(y.gameName, APP_LOCALE));
  const nameOf = (id: string) => players.find((p) => p.id === id)!.gameName;

  const pair = idA && idB ? await getRivals(idA, idB, queueType) : null;
  const comparison = pair && buildComparison({ a: pair[0], b: pair[1], flex });

  let prompt = null;
  if (!comparison) {
    const ladder = await getLeaderboard({ queue: queueType });
    const picked = idA ?? idB;
    const race = picked ? null : suggestedMatchup(ladder);
    const near = picked ? nearestRivals(ladder, picked) : [];
    const unknown = a.status === "unknown" || b.status === "unknown";
    const title = same
      ? `${nameOf(idA!)} vs ${nameOf(idA!)} is a draw`
      : picked
        ? `Who should ${nameOf(picked)} take on?`
        : "Pick two friends and settle it";
    const sub = unknown
      ? "That link points to somebody who isn’t tracked here. Pick someone else."
      : same
        ? "Pick somebody else to beat."
        : players.length < 2
          ? "It takes two tracked players to have a rivalry."
          : picked
            ? near.length > 0
              ? "Pick somebody above, or start with whoever is closest on the ladder."
              : "Pick somebody above."
            : "Rank, form, champions and how you do as a team.";
    prompt = (
      <>
        <h1 className="mt-5 text-[clamp(28px,4vw,48px)] leading-[1.06] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">{title}</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">{sub}</p>
        {race && (
          <div className="mt-6 max-w-xl">
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Closest race in {flex ? "flex" : "solo"}</h2>
            <MatchupLink
              href={rivalsHref({ a: race.ahead.id, b: race.behind.id, flex })}
              title={`${race.ahead.gameName} vs ${race.behind.gameName}`}
              sub={apartText(race.gap)}
            />
          </div>
        )}
        {picked && near.length > 0 && (
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            {near.map(({ entry, gap }) => (
              <MatchupLink
                key={entry.id}
                href={rivalsHref({ a: idA ?? entry.id, b: idA ? entry.id : idB, flex })}
                title={entry.gameName}
                sub={`${prettyTier(entry.tier, entry.rank)} · ${apartText(gap)}`}
              />
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Panel aria-label="The match-up" className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Queue"
            options={[
              { label: "Solo / Duo", href: rivalsHref({ a: idA, b: idB }), active: !flex },
              { label: "Flex", href: rivalsHref({ a: idA, b: idB, flex: true }), active: flex },
            ]}
          />
          <PlayerPicker players={options} a={idA} b={idB} flex={flex} />
        </div>
        {comparison ? comparison.top : prompt}
      </Panel>
      {comparison?.panels}
    </div>
  );
}
