import { getHallOfShame } from "@/lib/hall-of-shame";
import { getTrackedPlayers } from "@/lib/players";
import { AwardBoard } from "@/components/award-board";
import { tiersById } from "@/components/finding";

export const dynamic = "force-dynamic";

export default async function HallOfShamePage() {
  const [result, players] = await Promise.all([getHallOfShame(), getTrackedPlayers()]);

  return (
    <AwardBoard
      page="Hall of shame"
      tone="loss"
      tiers={tiersById(players)}
      nobody={{ title: "Nobody to laugh at yet", sub: "Give it a few games. Someone always delivers." }}
      note="The fraud index, straight from synced match and rank data. Minimum sample sizes apply, so nobody gets roasted for one game."
      awards={[
        {
          title: "Biggest LP loss",
          subtitle: "Who bled the most LP this week",
          entries: result.biggestLpLoss7d,
          emptyMessage: "No one with enough snapshots lost LP in the last 7 days. Lucky.",
          headline: (names) => `${names} bled the most LP this week`,
          quip: "Thoughts and prayers.",
        },
        {
          title: "Worst recent win rate",
          subtitle: "Cold streak central",
          entries: result.worstRecentWinrate,
          emptyMessage: "No one with enough recent games qualifies. Go touch grass.",
          headline: (names, many) => `${names} ${many ? "have" : "has"} the worst win rate right now`,
          quip: "Someone has to be last.",
        },
        {
          title: "Most deaths per game",
          subtitle: "Feeding index",
          entries: result.mostDeathsPerGame,
          emptyMessage: "No one with enough games in the sample. Suspiciously clean.",
          headline: (names, many) => `${names} ${many ? "die" : "dies"} more than anyone`,
          quip: "The enemy jungler says thanks.",
        },
        {
          title: "Spammed games, poor results",
          subtitle: "Played a lot, didn’t go so well",
          entries: result.mostGamesSpammedPoorResults,
          emptyMessage: "No one spammed 3+ games under 40% win rate in the last 7 days.",
          headline: (names) => `${names} kept queueing and kept losing`,
          quip: "One more, surely.",
        },
        {
          title: "Biggest drop from peak",
          subtitle: "Fell off the ladder",
          entries: result.biggestDropFromPeak,
          emptyMessage: "No one dropped from their recent peak. Yet.",
          headline: (names, many) => `${names} ${many ? "have" : "has"} fallen the furthest`,
          quip: "The view was nice up there.",
        },
        {
          title: "Champion stubbornness",
          subtitle: "Kept picking a low win rate champion",
          entries: result.worstChampionStubbornness,
          emptyMessage: "No one stuck to a bad champion enough to qualify.",
          champion: true,
          headline: (names) => `${names} will not let it go`,
          quip: "There are other champions.",
        },
      ]}
    />
  );
}
