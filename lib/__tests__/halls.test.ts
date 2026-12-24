import { describe, expect, it } from "vitest";
import { computeHallOfFame } from "@/lib/hall-of-fame";
import { computeHallOfShame } from "@/lib/hall-of-shame";
import { daysAgo } from "@/lib/derived-stats";

function snap(days: number, tier: string, rank: string, leaguePoints: number, wins: number) {
  return { queueType: "RANKED_SOLO_5x5", tier, rank, leaguePoints, wins, losses: 0, createdAt: daysAgo(days) };
}
const player = (rankSnapshots: ReturnType<typeof snap>[]) => [
  { id: "p", gameName: "P", tagLine: "EUW", rankSnapshots, matches: [] },
];

describe("halls: LP categories", () => {
  it("a promotion to a new peak is a climb, not a drop", () => {
    const input = player([snap(20, "GOLD", "I", 60, 10), snap(1, "PLATINUM", "IV", 19, 14)]);
    expect(computeHallOfShame(input).biggestDropFromPeak).toEqual([]);
    expect(computeHallOfFame(input).biggestClimbFromLow[0].value).toBe(59);
  });

  it("a demotion counts the full ladder distance", () => {
    const input = player([snap(20, "PLATINUM", "IV", 20, 10), snap(1, "GOLD", "I", 75, 12)]);
    expect(computeHallOfShame(input).biggestDropFromPeak[0].value).toBe(45);
  });

  it("one snapshot in the window is enough when there is an earlier one", () => {
    const up = player([snap(40, "GOLD", "I", 10, 10), snap(1, "GOLD", "I", 30, 11)]);
    expect(computeHallOfFame(up).biggestLpGain7d[0].value).toBe(20);
    expect(computeHallOfFame(up).biggestClimbFromLow[0].value).toBe(20);
    const down = player([snap(40, "GOLD", "I", 30, 10), snap(1, "GOLD", "I", 10, 11)]);
    expect(computeHallOfShame(down).biggestLpLoss7d[0].value).toBe(-20);
    expect(computeHallOfShame(down).biggestDropFromPeak[0].value).toBe(20);
  });

  it("a season reset is not a drop", () => {
    const input = player([snap(20, "DIAMOND", "I", 50, 200), snap(1, "GOLD", "I", 50, 5)]);
    expect(computeHallOfShame(input).biggestLpLoss7d).toEqual([]);
    expect(computeHallOfShame(input).biggestDropFromPeak).toEqual([]);
  });
});
