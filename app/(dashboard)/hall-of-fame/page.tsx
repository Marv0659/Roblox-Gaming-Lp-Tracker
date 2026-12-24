import { getHallOfFame } from "@/lib/hall-of-fame";
import { getTrackedPlayers } from "@/lib/players";
import { AwardBoard } from "@/components/award-board";
import { tiersById } from "@/components/finding";

export const dynamic = "force-dynamic";

export default async function HallOfFamePage() {
  const [result, players] = await Promise.all([getHallOfFame(), getTrackedPlayers()]);

  return (
    <AwardBoard
      page="Hall of fame"
      tone="win"
      tiers={tiersById(players)}
      nobody={{ title: "Nobody is famous yet", sub: "Win a few games and sync. The bar is on the floor." }}
      note="Biggest climbers, hot streaks and clean play, from the same synced data as the hall of shame. Just the nice bits."
      awards={[
        {
          title: "Biggest LP gain",
          subtitle: "Who gained the most LP this week",
          entries: result.biggestLpGain7d,
          emptyMessage: "No one with enough snapshots gained LP in the last 7 days.",
          headline: (names, many) => `${names} ${many ? "are the biggest climbers" : "is the biggest climber"} this week`,
          quip: "Be nice, they will tell you about it anyway.",
        },
        {
          title: "Best recent win rate",
          subtitle: "Hot streak central",
          entries: result.bestRecentWinrate,
          emptyMessage: "No one with enough recent games qualifies yet.",
          headline: (names, many) => `${names} ${many ? "have" : "has"} the best win rate right now`,
          quip: "Queue with them while it lasts.",
        },
        {
          title: "Fewest deaths per game",
          subtitle: "Clean play",
          entries: result.fewestDeathsPerGame,
          emptyMessage: "No one with enough games in the sample.",
          headline: (names, many) => `${names} ${many ? "die" : "dies"} less than anyone`,
          quip: "Or hides better.",
        },
        {
          title: "Most games, great results",
          subtitle: "Played a lot and won",
          entries: result.mostGamesGreatResults,
          emptyMessage: "No one played 3+ games with 60%+ win rate in the last 7 days.",
          headline: (names, many) => `${names} ${many ? "play" : "plays"} a lot and ${many ? "win" : "wins"} anyway`,
          quip: "Suspicious.",
        },
        {
          title: "Biggest climb from low",
          subtitle: "Bounced back on the ladder",
          entries: result.biggestClimbFromLow,
          emptyMessage: "No one climbed from a recent low. Yet.",
          headline: (names, many) => `${names} ${many ? "have" : "has"} bounced back the most`,
          quip: "We do not talk about how they got down there.",
        },
        {
          title: "Best champion mastery",
          subtitle: "Dominating on a pick",
          entries: result.bestChampionMastery,
          emptyMessage: "No one has 4+ games on a champion with 60%+ win rate yet.",
          champion: true,
          headline: (names, many) => `${names} ${many ? "have" : "has"} found a champion that works`,
          quip: "Ban it.",
        },
      ]}
    />
  );
}
