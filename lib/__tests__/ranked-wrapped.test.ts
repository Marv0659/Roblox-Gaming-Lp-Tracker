import { describe, expect, it } from "vitest";
import { countDemotions, pickLpAwardWinners } from "@/lib/ranked-wrapped";

const row = (id: string, netLp: number, soloSnapshots = 5, rankedGames = 20) => ({ id, netLp, soloSnapshots, rankedGames });

describe("pickLpAwardWinners", () => {
  it("picks the biggest gain and the biggest loss", () => {
    const { climber, loser } = pickLpAwardWinners([row("a", 10), row("b", 80), row("c", -5), row("d", -60)]);
    expect(climber?.id).toBe("b");
    expect(loser?.id).toBe("d");
  });

  it("has no loser when nobody lost LP, and no climber when nobody gained", () => {
    expect(pickLpAwardWinners([row("a", 10), row("b", 0, 0)]).loser).toBeNull();
    expect(pickLpAwardWinners([row("a", -10), row("b", 0)]).climber).toBeNull();
  });

  it("needs at least two solo snapshots", () => {
    expect(pickLpAwardWinners([row("a", 50, 1), row("b", -50, 1)])).toEqual({ climber: null, loser: null });
  });
});

describe("countDemotions", () => {
  const event = (eventType: string, rankBefore: string, rankAfter: string) => ({
    trackedPlayerId: "p",
    eventType,
    tierBefore: "GOLD",
    rankBefore,
    tierAfter: "GOLD",
    rankAfter,
  });

  it("ignores legacy rows where the division did not change", () => {
    const counts = countDemotions([event("DEMOTED", "II", "II"), event("DEMOTED", "II", "III"), event("PROMOTED", "III", "II")]);
    expect(counts.get("p")).toBe(1);
  });
});
