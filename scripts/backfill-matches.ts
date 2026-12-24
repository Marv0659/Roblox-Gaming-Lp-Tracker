/**
 * Finds ranked games that earlier syncs skipped, and stores them with --apply.
 *
 *   npm run backfill                        report only, writes nothing
 *   npm run backfill -- --apply             store the missing games
 *   npm run backfill -- --since=2026-03-01  start date (default: when each player was added)
 *
 * Uses DATABASE_URL and RIOT_API_KEY from .env. Safe to stop and run again. LP for these games
 * can't be recovered: that needs a rank snapshot taken at the time.
 */

import { prisma } from "@/lib/db";
import { findPendingMatches, syncMatchesForPlayer } from "@/lib/riot";

async function main() {
  const apply = process.argv.includes("--apply");
  const sinceArg = process.argv.find((a) => a.startsWith("--since="))?.slice("--since=".length);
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

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
