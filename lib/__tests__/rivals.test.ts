import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { rivalsHref } from "@/app/(dashboard)/rivals/href";
import type { LeaderboardEntry } from "@/lib/leaderboard";
import type { SnapshotLike } from "@/lib/lp-history";
import {
  compareStats,
  lpTrack,
  mainRole,
  nearestRivals,
  readRivalParams,
  rivalVerdict,
  sharedChampions,
  suggestedMatchup,
  togetherStats,
  type Rival,
  type RivalGame,
  type StatComparison,
} from "@/lib/rivals";

const NOW = new Date("2026-12-24T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const snap = (daysAgo: number, leaguePoints: number, over: Partial<SnapshotLike> = {}): SnapshotLike => ({
  createdAt: day(daysAgo), queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints, wins: 30, losses: 20, ...over,
});
const game = (i: number, over: Partial<RivalGame> = {}): RivalGame => ({
  matchId: `m${i}`, championId: 103, championName: "Ahri", teamPosition: "MIDDLE", win: i % 2 === 0,
  kills: 4, deaths: 4, assists: 4, cs: 180, damageDealt: 18000, visionScore: 30, gameStartAt: day(i), gameDuration: 1800, ...over,
});
const games = (n: number, over: Partial<RivalGame> = {}, prefix = "") =>
  Array.from({ length: n }, (_, i) => ({ ...game(i, over), matchId: `${prefix}${i}` }));
const rival = (gameName: string, over: Partial<Rival> = {}): Rival => ({
  id: gameName, gameName, tagLine: "EUW", snapshots: [snap(1, 50)], games: [], ...over,
});
const entry = (id: string, tier: string, rank: string, leaguePoints: number): LeaderboardEntry => ({
  id, gameName: id, tagLine: "EUW", region: "euw1", tier, rank, leaguePoints, wins: 1, losses: 1, winrate: 50, snapshotAt: NOW,
});

describe("readRivalParams", () => {
  const known = new Set(["x", "y"]);
  it("tells picked, missing, unknown and doubled players apart", () => {
    expect(readRivalParams({ a: "x", b: "y", queue: "flex" }, known)).toEqual({
      a: { status: "ok", id: "x" }, b: { status: "ok", id: "y" }, same: false, flex: true,
    });
    expect(readRivalParams({ a: "nope" }, known)).toMatchObject({ a: { status: "unknown" }, b: { status: "none" }, same: false, flex: false });
    expect(readRivalParams({ a: ["x", "y"], b: "x", queue: "banana" }, known)).toMatchObject({ same: true, flex: false });
    expect(readRivalParams({ a: "nope", b: "nope" }, known).same).toBe(false);
  });

  it("writes links that read back the same", () => {
    expect(rivalsHref({ a: "x", b: "y" })).toBe("/rivals?a=x&b=y&queue=solo");
    expect(rivalsHref({ flex: true })).toBe("/rivals?queue=flex");
    expect(rivalsHref({})).toBe("/rivals");
  });
});

describe("suggestions", () => {
  const ladder = [entry("top", "EMERALD", "I", 90), entry("two", "EMERALD", "I", 80), entry("three", "GOLD", "I", 60), entry("four", "GOLD", "I", 55)];
  it("offers the closest race, and nothing with fewer than two ranked", () => {
    const s = suggestedMatchup(ladder)!;
    expect([s.ahead.id, s.behind.id, s.gap]).toEqual(["three", "four", 5]);
    expect(suggestedMatchup(ladder.slice(0, 1))).toBeNull();
  });
  it("finds the nearest players on either side", () => {
    expect(nearestRivals(ladder, "three", 2).map((n) => [n.entry.id, n.gap])).toEqual([["four", 5], ["two", 820]]);
    expect(nearestRivals(ladder, "unranked")).toEqual([]);
  });
});

describe("compareStats", () => {
  it("picks a leader per stat and counts them", () => {
    const a = rival("a", { snapshots: [snap(40, 10), snap(1, 50)], games: games(20, { kills: 12 }) });
    const b = rival("b", { snapshots: [snap(40, 60), snap(1, 50)], games: games(20, { cs: 240 }) });
    const s = compareStats(a, b, NOW);
    const row = (key: string) => s.rows.find((r) => r.key === key)!;
    expect(row("lp")).toMatchObject({ a: "+40", b: "−10", leader: "a" });
    expect(row("season")).toMatchObject({ a: "60.0%", b: "60.0%", leader: "level" });
    expect(row("kda")).toMatchObject({ a: "4.00", b: "2.00", leader: "a" });
    expect(row("cs")).toMatchObject({ a: "6.0", b: "8.0", leader: "b" });
    expect(s).toMatchObject({ judged: 7, leads: { a: 2, b: 1 }, sameRole: true });
  });

  it("does not judge CS, damage and vision across different roles", () => {
    const s = compareStats(rival("a", { snapshots: [snap(9, 40), snap(1, 50)], games: games(20) }), rival("b", { snapshots: [snap(9, 40), snap(1, 50)], games: games(20, { teamPosition: "UTILITY", cs: 30 }) }), NOW);
    expect(s.rows.filter((r) => r.leader === null).map((r) => r.key)).toEqual(["cs", "damage", "vision"]);
    expect(s.roles).toEqual({ a: "Mid", b: "Support" });
  });

  it("shows but does not judge too few games, and copes with none", () => {
    const s = compareStats(rival("a", { games: games(9, { kills: 20 }) }), rival("b", { games: games(30) }), NOW);
    expect(s.rows.find((r) => r.key === "kda")).toMatchObject({ a: "6.00", leader: null });
    const empty = compareStats(rival("a", { snapshots: [] }), rival("b", { snapshots: [] }), NOW);
    expect(empty.judged).toBe(0);
    expect(empty.rows.every((r) => r.a === "—" && r.b === "—")).toBe(true);
  });

  it("calls LP unchanged when nothing was saved in the window, and unknown with one reading in it", () => {
    const s = compareStats(rival("a", { snapshots: [snap(60, 50)] }), rival("b"), NOW);
    expect(s.rows[0]).toMatchObject({ a: "0", b: "—", leader: null });
  });
});

describe("mainRole", () => {
  it("needs half the games and at least three", () => {
    expect(mainRole(["TOP", "TOP", "TOP", "JUNGLE"])).toBe("Top");
    expect(mainRole(["TOP", "TOP"])).toBeNull();
    expect(mainRole(["TOP", "TOP", "TOP", "JUNGLE", "JUNGLE", "MIDDLE", "MIDDLE"])).toBeNull();
  });
});

describe("rivalVerdict", () => {
  const stats = (a: number, b: number, level = 0) =>
    ({ rows: [], judged: a + b + level, leads: { a, b }, roles: { a: null, b: null }, sameRole: false }) as StatComparison;
  const up = rival("Up", { snapshots: [snap(1, 80)] });
  const down = rival("Down", { snapshots: [snap(1, 30)] });

  it("agrees, disagrees or shrugs depending on the stats", () => {
    expect(rivalVerdict(up, down, stats(4, 1, 1), false)).toEqual({
      title: "Up is better. Sorry, Down", sub: "50 LP ahead, and leads in 4 of 6 stats.",
    });
    expect(rivalVerdict(up, down, stats(1, 4), false)).toEqual({
      title: "Up has the rank, Down has the numbers", sub: "Up is 50 LP ahead, but Down leads in 4 of 5 stats.",
    });
    expect(rivalVerdict(down, up, stats(2, 2), false)).toEqual({
      title: "Up is 50 LP ahead", sub: "The stats are split 2–2, so rank settles it.",
    });
    expect(rivalVerdict(up, down, stats(2, 0), false).sub).toMatch(/Too few games/);
  });

  it("says the same whichever way round they are picked", () => {
    expect(rivalVerdict(up, down, stats(4, 1), false)).toEqual(rivalVerdict(down, up, stats(1, 4), false));
  });

  it("covers level LP and missing ranks", () => {
    const none = rival("None", { snapshots: [] });
    expect(rivalVerdict(up, up, stats(3, 1), false).title).toBe("Level on LP, but Up has better numbers");
    expect(rivalVerdict(up, up, stats(2, 2), false).title).toBe("Dead level");
    expect(rivalVerdict(none, up, stats(0, 0), true)).toEqual({
      title: "Up wins by showing up", sub: "None has no flex rank, so there is no LP to compare.",
    });
    expect(rivalVerdict(none, none, stats(0, 0), true).title).toBe("Neither is ranked in flex");
  });
});

describe("lpTrack", () => {
  it("leaves a hole where nothing was saved for over a week", () => {
    const t = lpTrack([snap(60, 10), snap(58, 20), snap(3, 60), snap(1, 70)]);
    expect(t.runs.map((r) => r.length)).toEqual([2, 2]);
    expect(t.holes.map(([from, to]) => to.ladder - from.ladder)).toEqual([40]);
    expect(t.points[0].label).toBe("Gold II · 10 LP");
  });

  it("starts over after a season reset, and copes with one reading or none", () => {
    expect(lpTrack([snap(20, 10), snap(10, 20, { wins: 1, losses: 0 })]).points).toHaveLength(1);
    expect(lpTrack([])).toEqual({ points: [], runs: [], holes: [] });
  });
});

describe("sharedChampions", () => {
  it("only lists champions both play, and needs five games each to name a winner", () => {
    const a = rival("a", { games: [...games(6, { win: true }), ...games(2, { championName: "Zed" }), ...games(3, { championName: "Vi" })] });
    const b = rival("b", { games: [...games(5, { win: false }), ...games(9, { championName: "Zed" })] });
    expect(sharedChampions(a, b).map((c) => [c.championName, c.a.games, c.b.games, c.leader])).toEqual([
      ["Ahri", 6, 5, "a"],
      ["Zed", 2, 9, null],
    ]);
  });
});

describe("togetherStats", () => {
  it("counts games on the same team, and how each does without the other", () => {
    const a = rival("a", { games: [...games(6, { win: true, kills: 9 }, "both"), ...games(10, { win: false }, "a")] });
    const b = rival("b", { games: [...games(6, { win: true }, "both"), ...games(4, {}, "b")] });
    expect(togetherStats(a, b)).toEqual({
      games: 6, wins: 6, winrate: 100, enough: true, apart: { a: 0, b: null }, betterKda: { a: 6, b: 0 },
    });
  });

  it("never counts a game with different results, and copes with none", () => {
    const t = togetherStats(rival("a", { games: games(1, { win: true }) }), rival("b", { games: games(1, { win: false }) }));
    expect(t).toMatchObject({ games: 0, winrate: null, enough: false });
  });
});
