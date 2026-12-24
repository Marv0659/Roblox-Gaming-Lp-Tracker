import { describe, expect, it } from "vitest";
import type { MatchDetail } from "@/lib/leaderboard";
import { buildMatchView, matchHeadline, matchNotes, pairLanes } from "@/lib/match-view";

const POS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const player = (teamId: number, i: number, over = {}) => ({
  teamId, championId: teamId + i, championName: `Champ${teamId + i}`, teamPosition: POS[i],
  kills: 2, deaths: 4, assists: 4, cs: 200, gold: 10000, damageDealt: 20000, visionScore: 20, ...over,
});
const friend = (gameName: string, championId: number, win: boolean, over = {}) => ({
  id: gameName, gameName, tagLine: "EUW", championId, championName: `Champ${championId}`, win,
  kills: 2, deaths: 4, assists: 4, cs: 200, gold: 10000, damageDealt: 20000, visionScore: 20,
  teamPosition: "MIDDLE", opponentChampionId: 202, opponentChampionName: "MonkeyKing", ...over,
});
const team = (teamId: number, win: boolean, kills: number) => ({ teamId, win, kills, towers: 5, dragons: 2, barons: 0 });
const match = (over: Partial<MatchDetail>): MatchDetail => ({
  id: "m", riotMatchId: "EUW1_1", gameStartAt: new Date(), gameDuration: 1800, queueId: 420, participants: [], players: [], teams: [], ...over,
});
const roster = (ours: number, over = {}) => [
  ...POS.map((_, i) => player(ours, i, i === 2 ? over : {})),
  ...POS.map((_, i) => player(ours === 100 ? 200 : 100, i)),
];

describe("buildMatchView", () => {
  it("puts the friends' team on the left, also when they are red side and lost", () => {
    const view = buildMatchView(
      match({ participants: [friend("mNa", 202, false)], players: roster(200), teams: [team(100, true, 30), team(200, false, 12)] }),
      false
    );
    expect(view).toMatchObject({ result: "loss", full: true });
    expect(view.lanes.map((l) => l.label)).toEqual(["Top", "Jungle", "Mid", "Bot", "Support"]);
    expect(view.lanes[2].ours).toMatchObject({ championName: "Champ202", friend: { gameName: "mNa" } });
    expect(view.lanes[2].theirs).toMatchObject({ championName: "Champ102", friend: null });
    expect(view.score[0]).toEqual({ label: "Kills", ours: 12, theirs: 30 });
  });

  it("marks a friend on the enemy team too", () => {
    const view = buildMatchView(
      match({
        participants: [friend("a", 100, true), friend("b", 101, true), friend("c", 204, false)],
        players: roster(100), teams: [team(100, true, 30), team(200, false, 12)],
      }),
      false
    );
    expect(view.result).toBe("split");
    expect(view.lanes.map((l) => [l.ours?.friend?.gameName, l.theirs?.friend?.gameName])).toEqual([
      ["a", undefined], ["b", undefined], [undefined, undefined], [undefined, undefined], [undefined, "c"],
    ]);
  });

  it("falls back to friends and the opponent's champion for older matches", () => {
    const view = buildMatchView(match({ participants: [friend("mNa", 102, true)] }), false);
    expect(view).toMatchObject({ full: false, score: [] });
    expect(view.lanes).toHaveLength(1);
    expect(view.lanes[0].theirs).toMatchObject({ championName: "Wukong", stats: null });
  });
});

describe("pairLanes", () => {
  it("still shows everyone when Riot repeats or leaves out a role", () => {
    const a = ["TOP", "TOP", null].map((teamPosition, i) => ({ teamPosition, n: `a${i}` }));
    const b = ["TOP", "UTILITY", "JUNGLE"].map((teamPosition, i) => ({ teamPosition, n: `b${i}` }));
    const lanes = pairLanes(a, b);
    expect(lanes).toHaveLength(3);
    expect(lanes.map((l) => l.ours?.n).sort()).toEqual(["a0", "a1", "a2"]);
    expect(lanes.map((l) => l.theirs?.n).sort()).toEqual(["b0", "b1", "b2"]);
  });
});

describe("words", () => {
  const one = (over = {}) =>
    buildMatchView(
      match({ participants: [friend("mNa", 102, true, over)], players: roster(100, over), teams: [team(100, true, 22), team(200, false, 10)] }),
      false
    );

  it("one friend: share of the kills and a fair lane verdict", () => {
    const good = one({ kills: 5, deaths: 2, assists: 13, cs: 240, damageDealt: 30000 });
    expect(matchHeadline(good)).toBe("mNa was in on 18 of 22 kills");
    const [own, lane] = matchNotes(good);
    expect(own.text).toBe("Took part in 82% of the team's kills.");
    expect(lane).toMatchObject({ headline: "Beat Champ202", tone: "good", text: "40 more CS and 50% more damage, 5 / 2 / 13 against 2 / 4 / 4." });
    expect(matchNotes(one({ damageDealt: 72000 }))[1].text).toContain("3.6 times the damage");
    expect(matchNotes(one())[1]).toMatchObject({ headline: "Even with Champ202", tone: "neutral" });
  });

  it("several friends: best and worst, without enemy stats on older matches", () => {
    const view = buildMatchView(
      match({ participants: [friend("Domiii", 1, false, { kills: 3, deaths: 9, assists: 1 }), friend("mNa", 2, false, { kills: 6, deaths: 1, assists: 6 })] }),
      false
    );
    expect(matchHeadline(view)).toBe("mNa did the work, Domiii did not");
    expect(matchNotes(view).map((n) => n.headline)).toEqual(["mNa on Champ2, 6 / 1 / 6", "Domiii on Champ1, 3 / 9 / 1"]);
  });

  it("says nothing about a remake", () => {
    const view = buildMatchView(match({ participants: [friend("mNa", 1, false)] }), true);
    expect([matchHeadline(view), matchNotes(view).length]).toEqual(["It never really started", 0]);
  });
});
