import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ prisma: { matchParticipant: { findMany } } }));

import { getDuoStats } from "@/lib/duo-stats";

const row = (matchId: string, player: string, win: boolean, over: { gameDuration?: number; earlySurrender?: boolean } = {}) => ({
  matchId,
  win,
  earlySurrender: over.earlySurrender ?? false,
  match: { gameDuration: over.gameDuration ?? 1800 },
  trackedPlayerId: player,
  trackedPlayer: { id: player, gameName: player, tagLine: "EUW" },
});

describe("getDuoStats", () => {
  beforeEach(() => findMany.mockReset());

  it("counts games on the same team, but no remakes", async () => {
    findMany.mockResolvedValue([
      row("won", "a", true), row("won", "b", true),
      row("lost", "a", false), row("lost", "b", false),
      row("short", "a", false, { gameDuration: 180 }), row("short", "b", false, { gameDuration: 180 }),
      row("flagged", "a", true, { earlySurrender: true }), row("flagged", "b", true, { earlySurrender: true }),
    ]);
    const [pair, ...others] = await getDuoStats();
    expect(others).toEqual([]);
    expect(pair).toMatchObject({ gamesTogether: 2, winsTogether: 1, lossesTogether: 1, winrate: 50 });
  });

  it("leaves out a pair that only shared a remake", async () => {
    findMany.mockResolvedValue([row("r", "a", true, { gameDuration: 90 }), row("r", "b", true, { gameDuration: 90 })]);
    expect(await getDuoStats()).toEqual([]);
  });
});
