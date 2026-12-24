/**
 * Hall of fame and Hall of shame: the first award with a winner becomes the headline,
 * the rest are cards with the leader on top and up to four runners-up below.
 */
import Link from "next/link";
import { Finding, joinNames } from "@/components/finding";
import { PlayerDot } from "@/components/ladder";
import { Panel, SectionTitle } from "@/components/lol";
import { championLabel } from "@/lib/champion-names";
import { tierHex } from "@/lib/tier-colors";
import { cn } from "@/lib/utils";

export type AwardEntry = {
  player: { id: string; gameName: string; tagLine: string };
  value: number;
  label: string;
  detail?: string;
};

export type Award = {
  title: string;
  subtitle: string;
  entries: AwardEntry[];
  emptyMessage: string;
  /** The detail on each entry is a champion name. */
  champion?: boolean;
  /** The finding when this award opens the page. `many` is true when several share first place. */
  headline: (names: string, many: boolean) => string;
  /** The teasing sentence after the numbers. */
  quip: string;
};

type Tiers = Map<string, string | undefined>;

const SHOWN = 5;

/** Turns "14 games, 43% WR" with detail "LeeSin" into a figure ("14 games") and a line ("43% won, Lee Sin"). */
function readable(entry: AwardEntry, champion?: boolean): { figure: string; line: string } {
  const label = entry.label.replace(/^-/, "−").replace("% WR", "% won").replace("deaths/game", "deaths a game");
  const detail = champion
    ? championLabel(entry.detail)
    : (entry.detail ?? "").replace(/^last (\d+) days$/, "in the last $1 days").replace(/^last (\d+) games$/, "over the last $1 games");
  const drift = /^(.*?) from (low|peak)$/.exec(label);
  if (drift) return { figure: drift[1], line: `from their ${detail.replace(/ in last (\d+)d$/, " in the last $1 days")}` };
  const [figure, ...rest] = label.split(", ");
  return { figure, line: [...rest, detail].filter(Boolean).join(", ") };
}

/** On a list the column is already named, so "3.8 deaths a game" is just "3.8". */
const shortFigure = (figure: string) => figure.replace(/ (won|deaths a game)$/, "");

function AwardCard({ award, tiers, tone, className }: { award: Award; tiers: Tiers; tone: string; className?: string }) {
  const [leader, ...rest] = award.entries.slice(0, SHOWN);
  const first = leader && readable(leader, award.champion);
  return (
    <Panel aria-label={award.title} className={cn("min-w-0 p-4 sm:p-6", className)}>
      <SectionTitle>{award.title}</SectionTitle>
      <p className="mt-0.5 text-[15px] text-muted-foreground">{leader ? award.subtitle : award.emptyMessage}</p>
      {leader && (
        <Link href={`/players/${leader.player.id}`} className="group mt-4 flex items-center gap-3 rounded-2xl bg-surface-2 px-3.5 py-3.5">
          <PlayerDot name={leader.player.gameName} tier={tiers.get(leader.player.id)} size={48} className={cn(!tiers.get(leader.player.id) && "bg-card")} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold break-words group-hover:underline">
              {leader.player.gameName} <span className="font-normal text-muted-foreground">#{leader.player.tagLine}</span>
            </span>
            <span className={cn("block text-2xl leading-tight font-bold tracking-tight tabular-nums", tone)}>{first.figure}</span>
            <span className="block text-[13px] text-muted-foreground">{first.line}</span>
          </span>
        </Link>
      )}
      {rest.length > 0 && (
        <ol start={2} className="mt-2">
          {rest.map((entry, i) => {
            const { figure, line } = readable(entry, award.champion);
            return (
              <li key={entry.player.id} className="border-b border-border last:border-b-0">
                <Link href={`/players/${entry.player.id}`} className="group flex min-h-13 items-center gap-3 py-2">
                  <span className="w-3 shrink-0 text-[13px] font-bold text-muted-foreground tabular-nums">{i + 2}</span>
                  <PlayerDot name={entry.player.gameName} tier={tiers.get(entry.player.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug font-semibold break-words group-hover:underline">{entry.player.gameName}</span>
                    {line !== first.line && <span className="block text-[13px] text-muted-foreground">{line}</span>}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{shortFigure(figure)}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/** Everyone on the headline award, with bars to show how far apart they are. */
function TopList({ award, tiers, tone }: { award: Award; tiers: Tiers; tone: string }) {
  const entries = award.entries.slice(0, SHOWN);
  const lines = new Set(entries.map((e) => readable(e, award.champion).line));
  const max = Math.max(...entries.map((e) => Math.abs(e.value)), 1);
  return (
    <div className="mt-6 rounded-2xl bg-surface-2 px-4 py-4 sm:px-5">
      <h2 className="font-semibold">
        {award.title} {lines.size === 1 && lines}
      </h2>
      <ol className="mt-3 grid gap-3.5">
        {entries.map((entry) => {
          const { figure, line } = readable(entry, award.champion);
          return (
            <li key={entry.player.id}>
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/players/${entry.player.id}`} className="min-w-0 text-[15px] leading-snug font-semibold break-words hover:underline">
                  {entry.player.gameName} <span className="font-normal text-muted-foreground">#{entry.player.tagLine}</span>
                </Link>
                <span className={cn("shrink-0 text-lg leading-tight font-bold tabular-nums", tone)}>{shortFigure(figure)}</span>
              </div>
              <div aria-hidden className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-card">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(2, (Math.abs(entry.value) / max) * 100)}%`,
                    background: tierHex(tiers.get(entry.player.id) ?? ""),
                  }}
                />
              </div>
              {lines.size > 1 && <p className="mt-1 text-[13px] text-muted-foreground">{line}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function AwardBoard({
  page,
  awards,
  tiers,
  tone,
  nobody,
  note,
}: {
  page: string;
  awards: Award[];
  tiers: Tiers;
  tone: "win" | "loss";
  /** Headline and line when no award has a winner. */
  nobody: { title: string; sub: string };
  note: string;
}) {
  const color = tone === "win" ? "text-win" : "text-loss";
  const top = awards.find((a) => a.entries.length > 0);
  const winners = top ? top.entries.filter((e) => e.value === top.entries[0].value).slice(0, SHOWN) : [];
  const lead = top && readable(top.entries[0], top.champion);
  const cards = awards.filter((a) => a !== top);
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      {top && lead ? (
        <Finding
          page={page}
          title={top.headline(joinNames(winners.map((e) => e.player.gameName)), winners.length > 1)}
          sub={
            <>
              <span className={cn("font-semibold", color)}>{lead.figure}</span> {lead.line}. {top.quip}
            </>
          }
          mark={winners.slice(0, 3).map((e, i) => (
            <PlayerDot
              key={e.player.id}
              name={e.player.gameName}
              tier={tiers.get(e.player.id)}
              size={winners.length > 1 ? 64 : 84}
              className={cn("ring-4 ring-card", i > 0 && "-ml-2")}
            />
          ))}
        >
          <TopList award={top} tiers={tiers} tone={color} />
        </Finding>
      ) : (
        <Finding page={page} title={nobody.title} sub={nobody.sub} />
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {cards.map((award, i) => (
          <AwardCard
            key={award.title}
            award={award}
            tiers={tiers}
            tone={color}
            // Five cards: two wide ones, then three. Six: three and three.
            className={cards.length === 5 && i < 2 ? "lg:col-span-3" : "lg:col-span-2"}
          />
        ))}
      </div>
      <p className="px-1 text-[13px] text-muted-foreground">{note}</p>
    </div>
  );
}
