import Link from "next/link";
import { notFound } from "next/navigation";
import { getMatchDetail } from "@/lib/leaderboard";

import { buildMatchView, matchHeadline, matchNotes, type Lane, type LanePlayer, type MatchView } from "@/lib/match-view";
import { cn, formatLongDay, formatNumber, formatTime } from "@/lib/utils";
import { ChampionIcon, Panel } from "@/components/lol";
import { FLEX_QUEUE_ID, isRemake, SOLO_QUEUE_ID } from "@/lib/league";

export const dynamic = "force-dynamic";

const QUEUE: Record<number, string> = { [SOLO_QUEUE_ID]: "Ranked Solo / Duo", [FLEX_QUEUE_ID]: "Ranked Flex" };

const RESULT: Record<MatchView["result"], { label: string; className: string }> = {
  win: { label: "Victory.", className: "text-win" },
  loss: { label: "Defeat.", className: "text-loss" },
  remake: { label: "Remake.", className: "text-muted-foreground" },
  split: { label: "Split lobby.", className: "" },
};

const NOTE_TONE = { good: "text-win", bad: "text-loss", neutral: "text-muted-foreground" };

const kda = (p: LanePlayer) => (p.stats ? `${p.stats.kills} / ${p.stats.deaths} / ${p.stats.assists}` : "");

/** Who did more damage in the lane; null when one side isn't known. */
function damageLead(lane: Lane): "ours" | "theirs" | null {
  if (!lane.ours?.stats || !lane.theirs?.stats) return null;
  return lane.ours.stats.damage >= lane.theirs.stats.damage ? "ours" : "theirs";
}

function PlayerCell({ player, right }: { player: LanePlayer | null; right?: boolean }) {
  if (!player) return null;
  const { friend } = player;
  return (
    <div className={cn("flex items-center gap-3", right && "flex-row-reverse text-right")}>
      <ChampionIcon
        championId={player.championId}
        championName={player.championName}
        className={cn(friend && "ring-2 ring-foreground ring-offset-2 ring-offset-card")}
      />
      {friend ? (
        <Link href={`/players/${friend.id}`} className="min-w-0 leading-snug hover:underline">
          <span className="block truncate font-bold">{friend.gameName}</span>
          <span className="block text-sm text-muted-foreground">{player.championName}</span>
        </Link>
      ) : (
        <span className="text-muted-foreground">{player.championName}</span>
      )}
    </div>
  );
}

function DamageBar({ value, max, lead, right }: { value: number; max: number; lead: boolean; right?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-1.5", right ? "items-start" : "items-end")}>
      <span className={cn(lead && "font-bold")}>{formatNumber(value)}</span>
      <span
        aria-hidden
        className={cn("h-2 rounded-full", !lead ? "bg-input" : right ? "bg-loss" : "bg-win")}
        style={{ width: `${max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0}%` }}
      />
    </div>
  );
}

function FullTable({ view }: { view: MatchView }) {
  const max = Math.max(1, ...view.lanes.flatMap((l) => [l.ours?.stats?.damage ?? 0, l.theirs?.stats?.damage ?? 0]));
  return (
    <table className="hidden w-full table-fixed text-left text-[15px] tabular-nums lg:table">
      <thead>
        <tr className="border-b border-border text-[13px] text-muted-foreground [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-normal">
          <th scope="col" className="w-[19%]">Your team</th>
          <th scope="col" className="w-[10%]">K / D / A</th>
          <th scope="col" className="w-[6%]">CS</th>
          <th scope="col" className="w-[11%] text-right">Damage</th>
          <th scope="col" className="w-[8%] text-center">Lane</th>
          <th scope="col" className="w-[11%]">Damage</th>
          <th scope="col" className="w-[6%] text-right">CS</th>
          <th scope="col" className="w-[10%] text-right">K / D / A</th>
          <th scope="col" className="w-[19%] text-right">Enemy team</th>
        </tr>
      </thead>
      <tbody>
        {view.lanes.map((lane, i) => {
          const { ours, theirs } = lane;
          const lead = damageLead(lane);
          return (
            <tr key={i} className="border-b border-border last:border-b-0 [&>td]:px-2 [&>td]:py-3">
              <td><PlayerCell player={ours} /></td>
              <td className="font-semibold">{ours && kda(ours)}</td>
              <td>{ours?.stats?.cs}</td>
              <td>{ours?.stats && <DamageBar value={ours.stats.damage} max={max} lead={lead === "ours"} />}</td>
              <td className="text-center text-muted-foreground">{lane.label}</td>
              <td>{theirs?.stats && <DamageBar value={theirs.stats.damage} max={max} lead={lead === "theirs"} right />}</td>
              <td className="text-right">{theirs?.stats?.cs}</td>
              <td className="text-right font-semibold">{theirs && kda(theirs)}</td>
              <td><PlayerCell player={theirs} right /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** One card per lane, for phones and tablets. */
function LaneCards({ view }: { view: MatchView }) {
  return (
    <ul className="flex flex-col gap-2 lg:hidden">
      {view.lanes.map((lane, i) => {
        const { ours, theirs } = lane;
        const lead = damageLead(lane);
        const total = (ours?.stats?.damage ?? 0) + (theirs?.stats?.damage ?? 0);
        const share = total > 0 ? Math.round(((ours?.stats?.damage ?? 0) / total) * 100) : 50;
        return (
          <li key={i} className="rounded-2xl bg-surface-2/60 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <PlayerCell player={ours} />
              <PlayerCell player={theirs} right />
            </div>
            <div className="mt-2 flex justify-between text-sm tabular-nums">
              <span className="font-semibold">{ours && kda(ours)}</span>
              <span className="text-muted-foreground">{lane.label}</span>
              <span className="font-semibold">{theirs && kda(theirs)}</span>
            </div>
            {lead && (
              <div
                role="img"
                aria-label={`${ours!.friend?.gameName ?? ours!.championName} did ${share}% of the damage in this lane`}
                className="mt-2 flex h-2 gap-1"
              >
                <span className={cn("rounded-full", lead === "ours" ? "bg-win" : "bg-input")} style={{ width: `${share}%` }} />
                <span className={cn("flex-1 rounded-full", lead === "theirs" ? "bg-loss" : "bg-input")} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Matches from before all 10 players were saved: friends only, with their lane opponent's champion. */
function FriendsOnly({ view, minutes }: { view: MatchView; minutes: number }) {
  return (
    <ul>
      {view.lanes.map((lane, i) => {
        const s = lane.ours!.stats!;
        return (
          <li key={i} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-border py-4 last:border-b-0">
            <div className="min-w-0 flex-[1_1_220px]">
              <PlayerCell player={lane.ours} />
            </div>
            <div className="flex-[0_1_150px] text-sm text-muted-foreground">
              {lane.theirs ? (
                <>
                  {lane.label && `${lane.label} `}vs <span className="text-foreground">{lane.theirs.championName}</span>
                </>
              ) : (
                lane.label
              )}
            </div>
            <dl className="grid flex-[2_1_420px] grid-cols-[1.4fr_1fr_1fr_1fr] gap-3 tabular-nums">
              {[
                ["K / D / A", kda(lane.ours!)],
                ["CS", `${s.cs}`, minutes > 0 ? `${(s.cs / minutes).toFixed(1)} a min` : ""],
                ["Damage", formatNumber(s.damage)],
                ["Vision", `${s.vision}`],
              ].map(([label, value, sub]) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted-foreground">{label}</dt>
                  <dd className="font-semibold">
                    {value}
                    {sub && <span className="hidden text-sm font-normal text-muted-foreground sm:inline"> · {sub}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const match = await getMatchDetail(id);
  if (!match) notFound();

  const view = buildMatchView(match, isRemake(match));
  const notes = matchNotes(view);
  const result = RESULT[view.result];
  const minutes = match.gameDuration / 60;

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Panel className="px-5 pt-3 pb-6 sm:px-7">
        <Link href="/games" className="inline-flex min-h-11 items-center text-sm font-semibold text-muted-foreground hover:text-foreground">
          ← All games
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div className="min-w-0 flex-[999_1_420px]">
            <h1 className="text-[clamp(28px,4vw,44px)] leading-[1.08] font-bold tracking-tight text-balance">
              <span className={result.className}>{result.label}</span> {matchHeadline(view)}
            </h1>
            <p className="mt-2 text-[17px] text-muted-foreground">
              {QUEUE[match.queueId] ?? `Queue ${match.queueId}`} · {formatLongDay(match.gameStartAt)}, {formatTime(match.gameStartAt)} ·{" "}
              {Math.round(minutes)} minutes
            </p>
          </div>
          {view.score.length > 0 && (
            <dl className="grid flex-[1_1_auto] grid-cols-4 gap-2 sm:flex-none">
              {view.score.map((s) => (
                <div key={s.label} className="rounded-2xl bg-surface-2 px-3 py-2.5 sm:min-w-22 sm:px-4">
                  <dd className="text-lg font-bold whitespace-nowrap tabular-nums sm:text-xl">
                    {s.ours} <span className="text-muted-foreground">: {s.theirs}</span>
                  </dd>
                  <dt className="text-[13px] text-muted-foreground">{s.label}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
      </Panel>

      <Panel aria-label={view.full ? "Lane by lane" : "Your friends in this game"} className="p-4 sm:px-6">
        {view.full ? (
          <>
            <FullTable view={view} />
            <LaneCards view={view} />
            <p className="mt-3 text-sm text-muted-foreground lg:px-2">
              The coloured bar did more damage in that lane. Friends have a ring around their champion.
            </p>
          </>
        ) : (
          <>
            <FriendsOnly view={view} minutes={minutes} />
            <p className="mt-2 text-sm text-muted-foreground">
              This game was saved before the tracker stored all 10 players, so only friends are shown.
            </p>
          </>
        )}
      </Panel>

      {notes.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {notes.map((n) => (
            <Panel key={n.title} className="p-6">
              <p className={cn("font-bold", NOTE_TONE[n.tone])}>{n.title}</p>
              <p className="mt-1 text-2xl leading-tight font-bold tracking-tight text-balance">{n.headline}</p>
              <p className="mt-2 text-muted-foreground">{n.text}</p>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
