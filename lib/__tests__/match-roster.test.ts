import { describe, expect, it } from "vitest";
import { matchPlayerRows, matchTeamRows } from "@/lib/riot/match-roster";
import type { MatchDto } from "@/types/riot";

const player = (teamId: number, championName: string, over = {}) => ({
  puuid: `puuid-${championName}`,
  championId: championName.length,
  championName,
  teamId,
  teamPosition: "MIDDLE",
  individualPosition: "MIDDLE",
  kills: 1,
  deaths: 2,
  assists: 3,
  win: teamId === 100,
  totalMinionsKilled: 200,
  neutralMinionsKilled: 10,
  goldEarned: 9000,
  totalDamageDealtToChampions: 20000,
  visionScore: 15,
  ...over,
});

const match = {
  metadata: { matchId: "EUW1_1" },
  info: {
    participants: [player(100, "Syndra"), player(200, "Zoe", { neutralMinionsKilled: undefined, teamPosition: "" })],
    teams: [
      { teamId: 100, win: true, objectives: { champion: { kills: 22 }, tower: { kills: 9 }, dragon: { kills: 2 }, baron: { kills: 0 } } },
      { teamId: 200, win: false },
    ],
  },
} as unknown as MatchDto;

describe("match roster", () => {
  it("keeps every player's champion and stats, but nothing that identifies them", () => {
    const rows = matchPlayerRows(match);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ teamId: 100, championName: "Syndra", cs: 210, damageDealt: 20000 });
    expect(rows[1]).toMatchObject({ teamId: 200, cs: 200, teamPosition: null });
    expect(JSON.stringify(rows)).not.toContain("puuid");
  });

  it("maps team objectives, with 0 when Riot leaves them out", () => {
    expect(matchTeamRows(match)).toEqual([
      { teamId: 100, win: true, kills: 22, towers: 9, dragons: 2, barons: 0 },
      { teamId: 200, win: false, kills: 0, towers: 0, dragons: 0, barons: 0 },
    ]);
  });
});
