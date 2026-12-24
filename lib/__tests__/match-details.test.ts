import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ match: { update: vi.fn() } }));
const riot = vi.hoisted(() => ({ getMatchIdsByPuuid: vi.fn(), getMatchById: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/riot/match", () => riot);
vi.mock("@/lib/last-hope/enrich", () => ({ enrichNewMatchForLastHope: vi.fn() }));

import { fillMatchDetails, type MatchWithoutDetails } from "@/lib/riot";
import { RiotApiError } from "@/lib/riot/client";

const stored = (roster: number, ...participants: [id: string, puuid: string, extendedStats: boolean][]): MatchWithoutDetails => ({
  id: "m",
  riotMatchId: "EUW1_1",
  gameStartAt: new Date(0),
  _count: { players: roster },
  participants: participants.map(([id, puuid, extendedStats]) => ({ id, extendedStats, trackedPlayer: { puuid, routingRegion: "europe" } })),
});
const written = () => db.match.update.mock.calls[0]![0].data;

beforeEach(() => {
  vi.resetAllMocks();
  const participant = (puuid: string, totalTimeSpentDead: number) => ({ puuid, teamId: 100, totalMinionsKilled: 0, totalTimeSpentDead });
  riot.getMatchById.mockResolvedValue({ metadata: { matchId: "EUW1_1" }, info: { participants: [participant("pa", 90), participant("pb", 40)], teams: [] } });
});

describe("fillMatchDetails", () => {
  it("fills the lobby and only the results without extended stats", async () => {
    const r = await fillMatchDetails(stored(0, ["a", "pa", false], ["b", "pb", true]));
    expect(r).toEqual({ playersFilled: 1, playersNotFound: 0 });
    expect(Object.keys(written()).sort()).toEqual(["participants", "players", "teams"]);
    expect(written().participants.update).toHaveLength(1);
    expect(written().participants.update[0]).toMatchObject({ where: { id: "a" }, data: { timeSpentDead: 90, extendedStats: true } });
    expect(written().participants.update[0].data).not.toHaveProperty("kills");
  });

  it("leaves a stored lobby alone", async () => {
    await fillMatchDetails(stored(10, ["a", "pa", false]));
    expect(Object.keys(written())).toEqual(["participants"]);
  });

  it("writes nothing when Riot no longer has the game", async () => {
    riot.getMatchById.mockRejectedValue(new RiotApiError("not found", 404));
    expect(await fillMatchDetails(stored(0, ["a", "pa", false]))).toBe("gone");
    expect(db.match.update).not.toHaveBeenCalled();
  });

  it("passes on other failures, so they are not mistaken for a missing game", async () => {
    riot.getMatchById.mockRejectedValue(new RiotApiError("bad key", 403));
    await expect(fillMatchDetails(stored(0, ["a", "pa", false]))).rejects.toThrow("bad key");
  });
});
