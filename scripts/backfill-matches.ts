/**
 * Repairs gaps in the stored ranked games. Reports only, unless you add --apply.
 *
 * Games that earlier syncs skipped:
 *   npm run backfill                        report only, writes nothing
 *   npm run backfill -- --apply             store the missing games
 *   npm run backfill -- --since=2026-03-01  start date (default: when each player was added)
 *
 * Stored games without the full lobby or the extended stats (time spent dead and so on):
 *   npm run backfill -- --details                    report only, asks Riot nothing
 *   npm run backfill -- --details --apply            download those games again and fill them in
 *   npm run backfill -- --details --apply --limit=10 only the 10 newest, to try it out
 *
 * In PowerShell, write npm.cmd instead of npm: plain npm loses everything after the --.
 *
 * Uses DATABASE_URL and RIOT_API_KEY from .env. Safe to stop and run again. LP for these games
 * can't be recovered: that needs a rank snapshot taken at the time.
 */

import "./quiet-database";
import { prisma } from "@/lib/db";
import { fillMatchDetails, findMatchesWithoutDetails, findPendingMatches, syncMatchesForPlayer } from "@/lib/riot";
import { formatDate } from "@/lib/utils";

/** Riot allows 100 requests per 2 minutes. This uses 80 of them, so the live site can still sync. */
const MS_PER_DOWNLOAD = 1500;
/** Then it isn't one bad game, but Riot, the key or the database. */
const MAX_FAILURES_IN_A_ROW = 5;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const has = (flag: string) => process.argv.includes(flag);
const valueOf = (flag: string) => process.argv.find((a) => a.startsWith(`${flag}=`))?.slice(flag.length + 1);

/** A mistyped flag must stop the run, not quietly do more than was asked. */
function checkArguments() {
  const known = ["--apply", "--details"];
  const unknown = process.argv.slice(2).filter((a) => a.startsWith("--") && !known.includes(a) && !/^--(since|limit)=/.test(a));
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(" ")}`);
}

async function storeMissingGames(apply: boolean) {
  const sinceArg = valueOf("--since");
  const since = sinceArg ? new Date(sinceArg) : null;
  if (since && Number.isNaN(since.getTime())) throw new Error(`Bad date: ${sinceArg}`);

  const players = await prisma.trackedPlayer.findMany({ orderBy: { createdAt: "asc" } });
  let total = 0;
  for (const player of players) {
    const from = since ?? player.createdAt;
    if (apply) {
      const { matchesAdded } = await syncMatchesForPlayer(player, from, Infinity);
      console.log(`${player.gameName}: ${matchesAdded} games added`);
      total += matchesAdded;
    } else {
      const { listed, pending } = await findPendingMatches(player, from);
      console.log(`${player.gameName}: ${pending.length} of ${listed} games missing`);
      total += pending.length;
    }
  }
  console.log(apply ? `Done, ${total} games added.` : `${total} missing (shared games count once per player). Nothing written; add --apply to store them.`);
}

async function fillInDetails(apply: boolean) {
  const limitArg = valueOf("--limit");
  const limit = limitArg == null ? Infinity : Number(limitArg);
  if (!(limit >= 1)) throw new Error(`Bad limit: ${limitArg}`);

  const [stored, all] = await Promise.all([prisma.match.count(), findMatchesWithoutDetails()]);
  const rows = all.flatMap((m) => m.participants).filter((p) => !p.extendedStats).length;
  console.log(`${all.length} of ${stored} stored games lack details:`);
  console.log(`  ${plural(all.filter((m) => m._count.players === 0).length, "game")} without the full lobby`);
  console.log(`  ${plural(rows, "player result")} without the extended stats`);

  const games = all.slice(0, limit);
  const minutes = Math.ceil((games.length * MS_PER_DOWNLOAD) / 60_000);
  if (!apply) {
    console.log(`Nothing written; add --apply to download ${plural(games.length, "game")} again and fill in what is missing (about ${minutes} min).`);
    return;
  }

  console.log(`Downloading ${plural(games.length, "game")}, about ${minutes} min. Safe to stop and run again.`);
  let filled = 0;
  let playersFilled = 0;
  let playersNotFound = 0;
  const gone: string[] = [];
  const failed: string[] = [];
  let failuresInARow = 0;
  for (const [i, game] of games.entries()) {
    const nextAt = Date.now() + MS_PER_DOWNLOAD;
    const label = `${game.riotMatchId} (${formatDate(game.gameStartAt)})`;
    try {
      const result = await fillMatchDetails(game);
      if (result === "gone") {
        gone.push(label);
      } else {
        filled++;
        playersFilled += result.playersFilled;
        playersNotFound += result.playersNotFound;
      }
      failuresInARow = 0;
    } catch (e) {
      failed.push(label);
      console.warn(`${label} failed: ${e instanceof Error ? e.message : e}`);
      if (++failuresInARow === MAX_FAILURES_IN_A_ROW) {
        console.error(`${MAX_FAILURES_IN_A_ROW} failures in a row, stopping here. Run it again when the problem is solved.`);
        break;
      }
    }
    if ((i + 1) % 50 === 0) console.log(`${i + 1} of ${games.length}`);
    if (i + 1 < games.length) await sleep(nextAt - Date.now());
  }

  console.log(`Done. ${plural(filled, "game")} filled in, with extended stats for ${plural(playersFilled, "player result")}.`);
  if (gone.length > 0) console.log(`${gone.length} skipped, Riot no longer has them: ${gone.join(", ")}`);
  if (playersNotFound > 0) console.log(`${plural(playersNotFound, "player result")} left unchanged: Riot's copy of the game doesn't have that player.`);
  if (failed.length > 0) {
    console.log(`${failed.length} failed and are unchanged. Run it again to retry: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

async function main() {
  checkArguments();
  await (has("--details") ? fillInDetails : storeMissingGames)(has("--apply"));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
