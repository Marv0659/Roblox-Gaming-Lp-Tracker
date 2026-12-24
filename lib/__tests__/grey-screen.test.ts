import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import {
  clock,
  computeGreyScreen,
  deadTime,
  greyFacts,
  MIN_GAMES_PER_GAME,
  perGameRanking,
  periodStart,
  readGreyPeriod,
  type GreyGame,
} from "@/lib/grey-screen";

let n = 0;
const game = (playerId: string, timeSpentDead: number | null, extra: Partial<GreyGame> = {}): GreyGame => ({
  playerId,
  matchId: `m${++n}`,
  playedAt: new Date(Date.UTC(2026, 11, 1, 0, n)),
  gameDuration: 1800,
  earlySurrender: false,
  win: true,
  deaths: 5,
  championId: 1,
  championName: "Annie",
  timeSpentDead,
  ...extra,
});
const times = (count: number, playerId: string, dead: number, extra?: Partial<GreyGame>) =>
  Array.from({ length: count }, () => game(playerId, dead, extra));

describe("computeGreyScreen", () => {
  it("counts only games that have a number, and says how many that is", () => {
    const s = computeGreyScreen([game("a", 100), game("a", null), game("a", 300), game("b", 50)]);
    expect(s.players[0]).toMatchObject({ playerId: "a", games: 3, counted: 2, dead: 400, perGame: 200, perDeath: 40 });
    expect(s).toMatchObject({ games: 4, counted: 3, dead: 450 });
  });

  it("counts a deathless game as zero, not as missing", () => {
    const [p] = computeGreyScreen([game("a", 0, { deaths: 0 })]).players;
    expect(p).toMatchObject({ counted: 1, dead: 0, perGame: 0, share: 0, perDeath: null });
  });

  it("leaves remakes out, by Riot's flag and by length", () => {
    const s = computeGreyScreen([game("a", 100), game("a", 900, { earlySurrender: true }), game("b", 60, { gameDuration: 180 })]);
    expect(s.players.map((p) => p.playerId)).toEqual(["a"]);
    expect(s).toMatchObject({ games: 1, dead: 100 });
  });

  it("puts players without any number last, with no averages", () => {
    const s = computeGreyScreen([game("none", null), game("none", null), game("zero", 0), game("top", 10)]);
    expect(s.players.map((p) => p.playerId)).toEqual(["top", "zero", "none"]);
    expect(s.players[2]).toMatchObject({ games: 2, counted: 0, perGame: null, share: null, worst: null });
  });

  it("finds the worst single game, and the latest one when two are equal", () => {
    const s = computeGreyScreen([game("a", 500), game("b", 700, { matchId: "old" }), game("a", 700, { matchId: "new" })]);
    expect(s.worst).toMatchObject({ matchId: "new", playerId: "a" });
  });

  it("copes with no games", () => {
    const s = computeGreyScreen([]);
    expect(s).toEqual({ players: [], games: 0, counted: 0, dead: 0, worst: null });
    expect(greyFacts(s, String)).toEqual([]);
  });
});

describe("perGameRanking", () => {
  it("needs enough counted games", () => {
    const s = computeGreyScreen([
      ...times(MIN_GAMES_PER_GAME - 1, "few", 900),
      game("few", null),
      ...times(MIN_GAMES_PER_GAME, "mild", 100),
      ...times(MIN_GAMES_PER_GAME, "bad", 200),
    ]);
    expect(perGameRanking(s.players).map((p) => p.playerId)).toEqual(["bad", "mild"]);
  });
});

describe("greyFacts", () => {
  it("names the right people", () => {
    const s = computeGreyScreen([...times(30, "Bad", 540), ...times(30, "Calm", 90, { deaths: 1 })]);
    const facts = greyFacts(s, (id) => id);
    expect(facts[0]).toContain("2 whole films");
    expect(facts[1]).toContain("Bad is dead for 30%");
    expect(facts[2]).toContain("Calm only sees 1:30");
    expect(facts[3]).toContain("Bad waits 108 seconds");
  });

  it("calls nobody the best when there is nobody to compare with", () => {
    const facts = greyFacts(computeGreyScreen(times(6, "Solo", 60)), String);
    expect(facts.some((f) => f.includes("only sees"))).toBe(false);
  });
});

describe("text and periods", () => {
  it("writes time dead, rounded down", () => {
    expect([40, 725, 3600, 7200, 12_000, 77_999].map(deadTime)).toEqual(["40 sec", "12 min", "1 hour", "2 hours", "3 h 20 min", "21 hours"]);
  });

  it("never writes 60 seconds in a clock", () => {
    expect([245, 59.6, 0].map(clock)).toEqual(["4:05", "1:00", "0:00"]);
  });

  it("reads the period, with 30 days for nonsense", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(periodStart(readGreyPeriod("week"), now)).toEqual(new Date("2026-12-17T12:00:00Z"));
    expect(periodStart(readGreyPeriod("all"), now)).toBeNull();
    expect(readGreyPeriod("nope").value).toBe("month");
    expect(readGreyPeriod(["week", "all"]).value).toBe("month");
  });
});
