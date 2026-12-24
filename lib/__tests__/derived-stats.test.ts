import { describe, expect, it } from "vitest";
import {
  currentLossStreak,
  currentWinStreak,
  lpChangeInWindow,
  lpGainedInWindow,
  snapshotsForWindow,
  winrateLastN,
  type MatchParticipantInput,
} from "@/lib/derived-stats";
import { isRemake } from "@/lib/league";

function m(win: boolean, gameDuration = 1800): MatchParticipantInput {
  return { win, championName: "Ahri", kills: 1, deaths: 1, assists: 1, gameStartAt: new Date(), gameDuration };
}

describe("derived stats", () => {
  it("detects remakes by duration", () => {
    expect(isRemake({ gameDuration: 180 })).toBe(true);
    expect(isRemake({ gameDuration: 900 })).toBe(false);
  });

  it("streaks count from the most recent game", () => {
    const games = [m(true), m(true), m(false), m(true)];
    expect(currentWinStreak(games)).toBe(2);
    expect(currentLossStreak(games)).toBe(0);
    expect(currentLossStreak([m(false), m(true)])).toBe(1);
  });

  it("winrate over last N", () => {
    expect(winrateLastN([m(true), m(false), m(true), m(true)], 2)).toBe(50);
    expect(winrateLastN([], 5)).toBeNull();
  });

  it("LP gained in window is tier-aware", () => {
    const since = new Date("2026-01-01T00:00Z");
    const snaps = [
      { queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 90, createdAt: new Date("2026-01-02T00:00Z") },
      { queueType: "RANKED_SOLO_5x5", tier: "PLATINUM", rank: "IV", leaguePoints: 40, createdAt: new Date("2026-01-03T00:00Z") },
      { queueType: "RANKED_SOLO_5x5", tier: "SILVER", rank: "I", leaguePoints: 0, createdAt: new Date("2025-12-01T00:00Z") },
      { queueType: "RANKED_FLEX_SR", tier: "IRON", rank: "IV", leaguePoints: 0, createdAt: new Date("2026-01-04T00:00Z") },
    ];
    expect(lpGainedInWindow(snaps.slice(0, 2), "RANKED_SOLO_5x5", since)).toBe(50);
    // The December snapshot is the rank held when the window opened.
    expect(lpGainedInWindow(snaps, "RANKED_SOLO_5x5", since)).toBe(540);
  });
});

describe("windowed LP baseline", () => {
  const since = new Date("2026-01-10T00:00Z");
  const s = (day: string, leaguePoints: number, games: number) => ({
    tier: "GOLD",
    rank: "II",
    leaguePoints,
    wins: games,
    losses: 0,
    createdAt: new Date(`2026-01-${day}T00:00Z`),
  });

  it("measures from the last snapshot before the window", () => {
    expect(lpChangeInWindow([s("12", 60, 12), s("05", 20, 10), s("01", 0, 9), s("11", 40, 11)], since)).toBe(40);
  });

  it("a single snapshot inside the window counts against the baseline", () => {
    expect(lpChangeInWindow([s("05", 20, 10), s("11", 40, 11)], since)).toBe(20);
  });

  it("falls back to the first snapshot inside the window", () => {
    expect(lpChangeInWindow([s("11", 40, 11), s("12", 55, 12)], since)).toBe(15);
  });

  it("is null with nothing to compare", () => {
    expect(lpChangeInWindow([], since)).toBeNull();
    expect(lpChangeInWindow([s("05", 20, 10)], since)).toBeNull();
    expect(lpChangeInWindow([s("11", 40, 11)], since)).toBeNull();
  });

  it("starts from the new season after a reset", () => {
    const old = { ...s("05", 80, 200), tier: "DIAMOND" };
    expect(lpChangeInWindow([old, s("11", 10, 5)], since)).toBeNull();
    expect(lpChangeInWindow([old, s("11", 10, 5), s("12", 30, 6)], since)).toBe(20);
    // Reset in the middle of the window.
    expect(snapshotsForWindow([old, { ...s("11", 90, 201), tier: "DIAMOND" }, s("12", 10, 5), s("13", 30, 6)], since)).toHaveLength(2);
  });
});
