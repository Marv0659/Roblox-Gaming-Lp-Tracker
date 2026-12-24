import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import {
  closestRace,
  emptyStepNote,
  groupByTier,
  ladderHeadline,
  ladderSteps,
  MAX_NAMES_PER_STEP,
  MAX_STAIRCASE_STEPS,
  stepHeights,
  type LadderEntry,
} from "@/lib/ladder";

function entry(gameName: string, tier: string, rank: string, leaguePoints: number, over: Partial<LadderEntry> = {}): LadderEntry {
  return {
    id: gameName, gameName, tagLine: "EUW", region: "euw1", tier, rank, leaguePoints,
    wins: 1, losses: 1, winrate: 50, snapshotAt: new Date(), change: 0, tierBefore: tier, ...over,
  };
}
const ma = entry("Maccen99", "EMERALD", "I", 75, { change: -107, tierBefore: "DIAMOND" });
const mna = entry("mNa", "EMERALD", "III", 82);
const tw = entry("TWINNNDIEZEL", "PLATINUM", "IV", 65);
const re = entry("Really2Nice", "PLATINUM", "IV", 60);
const ta = entry("Takiandos", "BRONZE", "III", 50);

describe("ladderSteps", () => {
  it("runs from the lowest rank in use to one above the highest, gaps included", () => {
    expect(ladderSteps([ma, mna, tw, re, ta]).map((s) => [s.tier, s.entries.length])).toEqual([
      ["BRONZE", 1], ["SILVER", 0], ["GOLD", 0], ["PLATINUM", 2], ["EMERALD", 2], ["DIAMOND", 0],
    ]);
  });

  it("puts Master, Grandmaster and Challenger on one top step, best first", () => {
    const steps = ladderSteps([entry("c", "CHALLENGER", "I", 900), entry("g", "GRANDMASTER", "I", 500), entry("m", "MASTER", "I", 20), ma, ta]);
    expect(steps).toHaveLength(MAX_STAIRCASE_STEPS);
    expect(steps.at(-1)).toMatchObject({ tier: "MASTER", label: "Master+" });
    expect(groupByTier(steps.at(-1)!.entries).map((g) => [g.tier, g.entries.length])).toEqual([["CHALLENGER", 1], ["GRANDMASTER", 1], ["MASTER", 1]]);
  });

  it("only says Master+ when somebody is above Master, and copes with nobody ranked", () => {
    expect(ladderSteps([entry("m", "MASTER", "I", 20)]).map((s) => s.label)).toEqual(["Master"]);
    expect(ladderSteps([entry("d", "DIAMOND", "I", 20)]).map((s) => s.label)).toEqual(["Diamond", "Master"]);
    expect(ladderSteps([])).toEqual([]);
  });
});

describe("stepHeights", () => {
  it("always rises, and leaves room for the names on a crowded low step", () => {
    const gold = Array.from({ length: 8 }, (_, i) => entry(`g${i}`, "GOLD", "II", i));
    const h = stepHeights(ladderSteps([ma, tw, ...gold]));
    expect([...h].sort((a, b) => a - b)).toEqual(h);
    expect(new Set(h).size).toBe(h.length);
    expect(h[0]).toBeGreaterThanOrEqual((MAX_NAMES_PER_STEP + 1) * 27 + 58);
  });
});

describe("ladderHeadline", () => {
  it("names the leader, the gap and a rank the leader has lost", () => {
    expect(ladderHeadline([ma, mna], false)).toEqual({
      title: "Maccen99 leads by 193 LP",
      sub: "The leader has slipped out of Diamond, and mNa is next in line.",
    });
  });

  it("covers a climb, a level lead, a lone player and an empty ladder", () => {
    expect(ladderHeadline([{ ...ma, change: 40, tierBefore: "EMERALD" }, mna], true)).toEqual({
      title: "Maccen99 leads flex by 193 LP",
      sub: "Up 40 LP in 30 days, but mNa is next in line.",
    });
    expect(ladderHeadline([tw, { ...re, leaguePoints: 65 }], false).title).toBe("TWINNNDIEZEL and Really2Nice are level");
    expect(ladderHeadline([tw], false).title).toBe("TWINNNDIEZEL leads alone");
    expect(ladderHeadline([], false).title).toBe("Nobody is ranked yet");
  });
});

describe("closestRace and emptyStepNote", () => {
  it("finds the smallest gap below the top two", () => {
    const race = closestRace([ma, { ...mna, rank: "I", leaguePoints: 74 }, tw, re, ta]);
    expect([race?.ahead.gameName, race?.behind.gameName, race?.gap]).toEqual(["TWINNNDIEZEL", "Really2Nice", 5]);
    expect(closestRace([ma, mna])?.gap).toBe(193);
    expect(closestRace([ma])).toBeNull();
  });

  it("says who used to hold an empty rank", () => {
    expect(emptyStepNote("DIAMOND", [ma, mna])).toBe("Empty. Maccen99 was here 30 days ago.");
    expect(emptyStepNote("MASTER", [ma, mna])).toBe("Nobody yet.");
    expect(emptyStepNote("MASTER", [{ ...ma, tierBefore: "GRANDMASTER" }])).toBe("Empty. Maccen99 was here 30 days ago.");
    expect(emptyStepNote("MASTER", [{ ...ma, tierBefore: null }])).toBe("Nobody yet.");
  });
});
