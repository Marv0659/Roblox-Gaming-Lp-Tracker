import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  trackedPlayer: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  match: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  rankSnapshot: { findFirst: vi.fn(), create: vi.fn() },
}));
const account = vi.hoisted(() => ({ getAccountByPuuid: vi.fn(), getAccountByRiotId: vi.fn() }));
const riot = vi.hoisted(() => ({ getMatchIdsByPuuid: vi.fn(), getMatchById: vi.fn() }));

vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/riot/match", () => riot);
vi.mock("@/lib/riot/account", () => account);
vi.mock("@/lib/riot/league", () => ({ getLeagueEntriesByPuuid: vi.fn(async () => []) }));
vi.mock("@/lib/last-hope/enrich", () => ({ enrichNewMatchForLastHope: vi.fn() }));

import { syncPlayer } from "@/lib/riot";
import { RiotApiError } from "@/lib/riot/client";
import { fetchAllPages, oldestFirst, syncStartTimeSeconds } from "@/lib/riot/sync-helpers";

const lastSyncedAt = new Date("2026-12-14T20:00:00Z");
const player = { id: "a", puuid: "pa", region: "euw1", routingRegion: "europe", gameName: "mNa", tagLine: "yurrr", lastSyncedAt };

function matchDto(id: string) {
  return {
    metadata: { matchId: id },
    info: {
      queueId: 420,
      gameStartTimestamp: 1,
      gameDuration: 1800,
      gameVersion: "16.1",
      participants: [{ puuid: "pa", totalMinionsKilled: 0 }, { puuid: "pb", totalMinionsKilled: 0 }],
    },
  };
}

/** Newest first, like Riot: n matches with ids EUW1_1..EUW1_n in solo queue. */
function riotHas(n: number) {
  const ids = Array.from({ length: n }, (_, i) => `EUW1_${n - i}`);
  riot.getMatchIdsByPuuid.mockImplementation(async (_r, _p, o) =>
    o.queue === 440 ? [] : ids.slice(o.start ?? 0, (o.start ?? 0) + o.count)
  );
}
const downloaded = () => riot.getMatchById.mock.calls.map((c) => c[1]);

beforeEach(() => {
  vi.resetAllMocks();
  db.trackedPlayer.findUnique.mockResolvedValue(player);
  db.trackedPlayer.findMany.mockResolvedValue([{ id: "a", puuid: "pa" }, { id: "b", puuid: "pb" }]);
  account.getAccountByPuuid.mockResolvedValue({ puuid: "pa", gameName: "mNa", tagLine: "yurrr" });
  db.match.findMany.mockResolvedValue([]);
  db.match.create.mockResolvedValue({ id: "m" });
  riot.getMatchById.mockImplementation(async (_r: string, id: string) => matchDto(id));
});

describe("syncPlayer", () => {
  it("stores every game after a long break, not just the newest ones", async () => {
    riotHas(130);
    const r = await syncPlayer("a", { maxDownloads: 200 });
    expect(r).toEqual({ matchesAdded: 130, complete: true });
  });

  it("finds older games even when a teammate's sync already stored a newer one", async () => {
    riotHas(3);
    db.match.findMany.mockResolvedValue([
      { id: "m3", riotMatchId: "EUW1_3", participantPuuids: ["pa", "pb"], participants: [{ trackedPlayerId: "a" }, { trackedPlayerId: "b" }] },
    ]);
    await syncPlayer("a");
    expect(downloaded()).toEqual(["EUW1_1", "EUW1_2"]);
    expect(riot.getMatchIdsByPuuid.mock.calls[0]![2].startTime).toBe(syncStartTimeSeconds(lastSyncedAt));
  });

  it("keeps its position until everything is stored, then moves it to the run's start", async () => {
    riotHas(5);
    const before = Date.now();
    const partial = await syncPlayer("a", { maxDownloads: 2 });
    expect(partial).toEqual({ matchesAdded: 2, complete: false });
    expect(downloaded()).toEqual(["EUW1_1", "EUW1_2"]);
    expect(db.trackedPlayer.update).not.toHaveBeenCalled();

    await syncPlayer("a", { maxDownloads: 5 });
    const moved = db.trackedPlayer.update.mock.calls[0]![0].data.lastSyncedAt.getTime();
    expect(moved).toBeGreaterThanOrEqual(before);
  });

  it("keeps its position when a download fails", async () => {
    riotHas(2);
    riot.getMatchById.mockRejectedValue(new RiotApiError("down", 500));
    await expect(syncPlayer("a")).rejects.toThrow("down");
    expect(db.trackedPlayer.update).not.toHaveBeenCalled();
  });

  it("skips a match Riot no longer has instead of getting stuck on it", async () => {
    riotHas(2);
    riot.getMatchById.mockRejectedValueOnce(new RiotApiError("gone", 404));
    expect(await syncPlayer("a")).toEqual({ matchesAdded: 1, complete: true });
  });

  it("limits a new player's first sync to recent games", async () => {
    db.trackedPlayer.findUnique.mockResolvedValue({ ...player, lastSyncedAt: null });
    riotHas(130);
    expect((await syncPlayer("a")).matchesAdded).toBe(20);
  });
});

describe("Riot ID changes", () => {
  const updates = () => db.trackedPlayer.update.mock.calls.map((c) => c[0].data);

  it("stores a new name or tag, and leaves an unchanged one alone", async () => {
    riotHas(0);
    await syncPlayer("a");
    expect(updates()).toEqual([{ lastSyncedAt: expect.any(Date) }]);

    account.getAccountByPuuid.mockResolvedValue({ puuid: "pa", gameName: "mNa", tagLine: "new" });
    await syncPlayer("a");
    expect(updates()).toContainEqual({ gameName: "mNa", tagLine: "new" });
  });

  it("keeps the old name and still syncs games when Riot can't find the account", async () => {
    riotHas(2);
    account.getAccountByPuuid.mockRejectedValue(new RiotApiError("not found", 404));
    expect(await syncPlayer("a")).toEqual({ matchesAdded: 2, complete: true });
    expect(updates()).toEqual([{ lastSyncedAt: expect.any(Date) }]);

    account.getAccountByPuuid.mockResolvedValue({ puuid: "pa" });
    await syncPlayer("a");
    expect(updates().some((d) => "gameName" in d)).toBe(false);
  });
});

describe("sync helpers", () => {
  it("fetchAllPages stops after a short page", async () => {
    const page = vi.fn(async (start: number, count: number) => Array(start === 0 ? count : 0).fill("x"));
    expect(await fetchAllPages(page)).toHaveLength(100);
    expect(page).toHaveBeenCalledTimes(2);
  });

  it("oldestFirst dedupes and sorts numerically", () => {
    expect(oldestFirst(["EUW1_10", "EUW1_9", "EUW1_10"])).toEqual(["EUW1_9", "EUW1_10"]);
  });
});
