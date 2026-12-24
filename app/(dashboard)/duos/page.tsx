import Link from "next/link";
import type { DuoPair } from "@/lib/duo-stats";
import { getDuoStats, getTrackedPlayers } from "@/lib/cached-data";
import { cn } from "@/lib/utils";
import { Finding, tiersById } from "@/components/finding";
import { PlayerDot } from "@/components/ladder";
import { Panel, SectionTitle, WinLossBar } from "@/components/lol";

export const dynamic = "force-dynamic";

const MIN_GAMES_FOR_BEST = 5;
const BEST_SHOWN = 6;

type Tiers = ReturnType<typeof tiersById>;

const pairKey = (duo: DuoPair) => `${duo.playerA.id}-${duo.playerB.id}`;

function wrTone(winrate: number): string {
  if (winrate >= 55) return "text-win";
  if (winrate < 45) return "text-loss";
  return "text-foreground";
}

/** What to say about the best pair. Being the best does not have to mean being good. */
function bestDuoTitle({ playerA, playerB, winrate }: DuoPair): string {
  const names = `${playerA.gameName} and ${playerB.gameName}`;
  return winrate >= 50 ? `${names} are the duo to beat` : `${names} are the best of a bad bunch`;
}

function DuoDots({ duo, tiers, size, ring = "ring-card" }: { duo: DuoPair; tiers: Tiers; size?: number; ring?: string }) {
  return (
    <span className="flex shrink-0">
      {[duo.playerA, duo.playerB].map((p, i) => (
        <PlayerDot key={p.id} name={p.gameName} tier={tiers.get(p.id)} size={size} className={cn("ring-2", ring, i > 0 && "-ml-1")} />
      ))}
    </span>
  );
}

/** One name per line, so two long ones fit on a phone. */
function DuoNames({ duo, tags = false }: { duo: DuoPair; tags?: boolean }) {
  return (
    <span className="min-w-0 flex-1 text-[15px] leading-snug">
      {[duo.playerA, duo.playerB].map((p) => (
        <Link key={p.id} href={`/players/${p.id}`} className="block truncate font-semibold hover:underline">
          {p.gameName}
          {tags && <span className="font-normal text-muted-foreground"> #{p.tagLine}</span>}
        </Link>
      ))}
    </span>
  );
}

export default async function DuosPage() {
  const [duos, players] = await Promise.all([getDuoStats(), getTrackedPlayers()]);
  const tiers = tiersById(players);
  const bestDuos = duos
    .filter((d) => d.gamesTogether >= MIN_GAMES_FOR_BEST)
    .sort((a, b) => {
      if (b.winrate !== a.winrate) return b.winrate - a.winrate;
      return b.gamesTogether - a.gamesTogether;
    });
  const [best, ...nextBest] = bestDuos.slice(0, BEST_SHOWN);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 sm:px-6">
      {duos.length === 0 ? (
        <Finding
          page="Duos"
          title="Nobody is queueing together"
          sub="No duo games yet. Play a solo / duo game with someone here, sync, and see who carried whom."
        />
      ) : !best ? (
        <Finding
          page="Duos"
          title="No duo has proved anything yet"
          sub={`No pairs with ${MIN_GAMES_FOR_BEST}+ games together yet. Commit to someone.`}
        />
      ) : (
        <Finding
          page="Duos"
          title={bestDuoTitle(best)}
          sub={
            <>
              <span className={cn("font-semibold", wrTone(best.winrate))}>{best.winrate.toFixed(1)}% won</span> over{" "}
              {best.gamesTogether} games on the same team.
            </>
          }
          mark={<DuoDots duo={best} tiers={tiers} size={72} />}
        >
          <div className="mt-6 max-w-md">
            <WinLossBar wins={best.winsTogether} losses={best.lossesTogether} />
          </div>
        </Finding>
      )}

      {duos.length > 0 && (
        <div className={cn("grid items-start gap-4", nextBest.length > 0 && "min-[1101px]:grid-cols-[minmax(0,1fr)_400px]")}>
          <Panel aria-label="All pairings" className="min-w-0 p-4 max-[1100px]:order-last sm:p-6">
            <SectionTitle>All pairings</SectionTitle>
            <p className="mt-0.5 text-[15px] text-muted-foreground">Everyone who has queued together, most games first.</p>
            <table className="mt-3 hidden w-full text-left text-[15px] sm:table">
              <thead>
                <tr className="border-b border-border text-[13px] text-muted-foreground [&>th]:px-2.5 [&>th]:py-1.5 [&>th]:font-normal [&>th]:whitespace-nowrap">
                  <th scope="col">Duo</th>
                  <th scope="col" className="text-right">Games</th>
                  <th scope="col" className="text-right">Won and lost</th>
                  <th scope="col" className="text-right">Win rate</th>
                </tr>
              </thead>
              <tbody>
                {duos.map((duo) => (
                  <tr key={pairKey(duo)} className="border-b border-border last:border-b-0 [&>*]:px-2.5 [&>*]:py-2.5">
                    <th scope="row" className="w-full max-w-0 font-normal">
                      <span className="flex items-center gap-3">
                        <DuoDots duo={duo} tiers={tiers} />
                        <DuoNames duo={duo} tags />
                      </span>
                    </th>
                    <td className="text-right tabular-nums">{duo.gamesTogether}</td>
                    <td className="text-right whitespace-nowrap text-muted-foreground tabular-nums">
                      {duo.winsTogether}W {duo.lossesTogether}L
                    </td>
                    <td className={cn("text-right font-bold tabular-nums", wrTone(duo.winrate))}>{duo.winrate.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-1 sm:hidden">
              {duos.map((duo) => (
                <li key={pairKey(duo)} className="border-b border-border py-3 last:border-b-0">
                  <div className="flex items-center gap-3">
                    <DuoDots duo={duo} tiers={tiers} />
                    <DuoNames duo={duo} tags />
                  </div>
                  <p className="mt-1.5 flex items-baseline justify-between text-[13px] text-muted-foreground tabular-nums">
                    <span>
                      {duo.gamesTogether} {duo.gamesTogether === 1 ? "game" : "games"}, {duo.winsTogether}W {duo.lossesTogether}L
                    </span>
                    <span className={cn("text-lg leading-none font-bold", wrTone(duo.winrate))}>{duo.winrate.toFixed(1)}%</span>
                  </p>
                </li>
              ))}
            </ul>
          </Panel>

          {nextBest.length > 0 && (
            <Panel aria-label="Best of the rest" className="min-w-0 p-4 sm:p-6">
              <SectionTitle>Best of the rest</SectionTitle>
              <p className="mt-0.5 text-[15px] text-muted-foreground">
                By win rate, with at least {MIN_GAMES_FOR_BEST} games together.
              </p>
              <ol start={2} className="mt-2">
                {nextBest.map((duo, i) => (
                  <li key={pairKey(duo)} className="border-b border-border py-3.5 last:border-b-0 last:pb-0">
                    <div className="mb-2.5 flex items-center gap-3">
                      <span className="w-3 shrink-0 text-[13px] font-bold text-muted-foreground tabular-nums">{i + 2}</span>
                      <DuoDots duo={duo} tiers={tiers} />
                      <DuoNames duo={duo} />
                    </div>
                    <WinLossBar wins={duo.winsTogether} losses={duo.lossesTogether} />
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
      )}
      <p className="px-1 text-[13px] text-muted-foreground">
        Counts games where two of you were on the same team in the same match. Solo / duo queue only.
      </p>
    </div>
  );
}
