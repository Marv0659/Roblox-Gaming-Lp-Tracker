import Link from "next/link";
import { getTrackedPlayers } from "@/lib/cached-data";
import { prettyTier, rankToLadderLp } from "@/lib/rank-utils";
import { tierColor } from "@/lib/tier-colors";
import { cn, formatShortDate, formatTime } from "@/lib/utils";
import { Finding, joinNames } from "@/components/finding";
import { PlayerDot } from "@/components/ladder";
import { LpBar, Panel, SectionTitle, WinLossBar } from "@/components/lol";
import { AddPlayerForm } from "./add-player-form";

export const dynamic = "force-dynamic";

type Player = Awaited<ReturnType<typeof getTrackedPlayers>>[number];

function syncedLabel(date: Date | null): string {
  if (!date) return "Never synced";
  const day = formatShortDate(date) === formatShortDate(new Date()) ? "today" : formatShortDate(date);
  return `Synced ${day}, ${formatTime(date)}`;
}

/** Everyone on the highest rank. More than one when they are level. */
function topPlayers(players: Player[]): Player[] {
  const ladderLp = (p: Player) => (p.rankSnapshots[0] ? rankToLadderLp(p.rankSnapshots[0]) : -Infinity);
  const best = Math.max(...players.map(ladderLp));
  return Number.isFinite(best) ? players.filter((p) => ladderLp(p) === best) : [];
}

function rosterTitle(players: Player[], top: Player[]): string {
  if (players.length === 0) return "Nobody is being watched yet";
  if (top.length === 0) return "Nobody here has a rank yet";
  const names = joinNames(top.map((p) => p.gameName));
  if (players.length === 1) return `${names} is here all alone`;
  return top.length > 1 ? `${names} share the top spot` : `${names} is the best of all ${players.length} of you`;
}

function PlayerRow({ player: p }: { player: Player }) {
  const snap = p.rankSnapshots[0];
  return (
    <Link
      href={`/players/${p.id}`}
      className="group grid min-h-15 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-5"
    >
      <PlayerDot name={p.gameName} tier={snap?.tier} size={42} />
      <span className="min-w-0">
        <span className="block truncate text-base leading-snug font-semibold group-hover:underline">
          {p.gameName} <span className="font-normal text-muted-foreground">#{p.tagLine}</span>
        </span>
        <span className="block text-[13px] text-muted-foreground">
          <span className="uppercase">{p.region}</span> · {syncedLabel(p.lastSyncedAt)}
        </span>
      </span>
      {snap ? (
        <>
          <span className="col-start-2 min-w-0 md:col-start-auto">
            <span className="mb-1.5 flex justify-between gap-2 text-[13px]">
              <span className={cn("font-semibold whitespace-nowrap", tierColor(snap.tier))}>{prettyTier(snap.tier, snap.rank)}</span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{snap.leaguePoints} LP</span>
            </span>
            <LpBar tier={snap.tier} lp={snap.leaguePoints} />
          </span>
          <span className="col-start-2 min-w-0 md:col-start-auto">
            <WinLossBar wins={snap.wins} losses={snap.losses} />
          </span>
        </>
      ) : (
        <span className="col-start-2 text-[15px] text-muted-foreground md:col-span-2 md:col-start-auto">Unranked · sync to fetch</span>
      )}
    </Link>
  );
}

export default async function PlayersPage() {
  const players = await getTrackedPlayers();
  const regions = [...new Set(players.map((p) => p.region.toUpperCase()))];
  const top = topPlayers(players);
  const rank = top[0]?.rankSnapshots[0];

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      <Finding
        page="Players"
        title={rosterTitle(players, top)}
        sub={
          players.length === 0 ? (
            "Add someone below by Riot ID and region (for example euw1 or na1)."
          ) : (
            <>
              {rank && (
                <>
                  <span className={cn("font-semibold", tierColor(rank.tier))}>
                    {prettyTier(rank.tier, rank.rank)}, {rank.leaguePoints} LP
                  </span>{" "}
                  in solo queue.{" "}
                </>
              )}
              {players.length} tracked {players.length === 1 ? "player" : "players"} in {joinNames(regions)}, private to your group.
            </>
          )
        }
        mark={
          top.length > 0 &&
          top.slice(0, 3).map((p, i) => (
            <PlayerDot
              key={p.id}
              name={p.gameName}
              tier={p.rankSnapshots[0]?.tier}
              size={top.length > 1 ? 64 : 84}
              className={cn("ring-4 ring-card", i > 0 && "-ml-2")}
            />
          ))
        }
      >
        {players.length > 0 && (
          <a
            href="#add"
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-surface-2 px-5 text-[15px] font-semibold hover:underline min-[1101px]:hidden"
          >
            Add a player
          </a>
        )}
      </Finding>

      <div className={cn("grid items-start gap-4", players.length > 0 && "min-[1101px]:grid-cols-[minmax(0,1fr)_340px]")}>
        {players.length > 0 && (
          <Panel aria-label="Everyone" className="min-w-0 p-4 sm:p-6">
            <SectionTitle>Everyone</SectionTitle>
            <p className="mt-0.5 text-[15px] text-muted-foreground">
              Newest first. Ranks come from the latest solo queue snapshot. Use Sync all in the menu to refresh everyone.
            </p>
            <ul className="mt-2">
              {players.map((p) => (
                <li key={p.id} className="border-b border-border last:border-b-0">
                  <PlayerRow player={p} />
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel
          id="add"
          aria-label="Add a player"
          className={cn("min-w-0 scroll-mt-4 p-4 sm:p-6", players.length === 0 && "min-[1101px]:max-w-[480px]")}
        >
          <SectionTitle>Add a player</SectionTitle>
          <p className="mt-0.5 mb-4 text-[15px] text-muted-foreground">
            Riot ID and region. Pasting <span className="text-foreground">Name#Tag</span> into either field fills both.
          </p>
          <AddPlayerForm />
        </Panel>
      </div>
    </div>
  );
}
