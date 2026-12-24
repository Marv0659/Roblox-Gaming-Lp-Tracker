import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { championLabel } from "@/lib/champion-names";
import { friendNames, gameResult, groupByDay, MAX_GAMES_SHOWN, parseGameCount, parseGameFilter, type Game } from "@/lib/games";

const game = (iso: string): Game => ({ id: iso, startAt: new Date(iso), duration: 1800, queueId: 420, result: "win", friends: [] });

describe("games list", () => {
  it("groups by day in Danish time, not UTC", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    const days = groupByDay(
      [game("2026-12-24T10:00:00Z"), game("2026-12-23T23:30:00Z"), game("2026-12-23T20:00:00Z"), game("2026-12-21T20:00:00Z"), game("2025-12-21T20:00:00Z")],
      now
    );
    expect(days.map((d) => [d.label, d.games.length])).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      ["21 December", 1],
      ["21 December 2025", 1],
    ]);
  });

  it("works out the result, also for remakes and friends on both teams", () => {
    expect(gameResult([{ win: true }, { win: true }], false)).toBe("win");
    expect(gameResult([{ win: false }], false)).toBe("loss");
    expect(gameResult([{ win: false }], true)).toBe("remake");
    expect(gameResult([{ win: true }, { win: false }], false)).toBe("split");
  });

  it("ignores bad values in the address", () => {
    expect(parseGameFilter("together")).toBe("together");
    expect(parseGameFilter("nope")).toBe("all");
    expect([parseGameCount(undefined), parseGameCount("60"), parseGameCount("-5"), parseGameCount("99999")]).toEqual([30, 60, 30, MAX_GAMES_SHOWN]);
  });

  it("shortens long lists of friends and writes champion names properly", () => {
    const names = (n: number) => ["mNa", "Fiezzari", "Apate", "Domiii", "Scryder"].slice(0, n).map((gameName) => ({ gameName }));
    expect([1, 2, 3, 5].map((n) => friendNames(names(n)))).toEqual(["mNa", "mNa and Fiezzari", "mNa, Fiezzari and Apate", "mNa, Fiezzari and 3 more"]);
    expect(["MonkeyKing", "KSante", "LeeSin", "JarvanIV", "Syndra", null].map(championLabel)).toEqual(["Wukong", "K'Sante", "Lee Sin", "Jarvan IV", "Syndra", "Unknown"]);
  });
});
