import { describe, expect, it } from "vitest";
import { extendedParticipantFields } from "@/lib/last-hope/extended";
import { computeLaningStats } from "@/lib/last-hope/laning";
import { averages, performanceScore, reviewSummary, goalProgress, groupBy, laneVsGame, metricValue, tagSummary, type LastHopeGame } from "@/lib/last-hope/stats";
import { TIER_BENCHMARKS } from "@/lib/last-hope/config";
import type { MatchDto, MatchTimelineDto, ParticipantDto } from "@/types/riot";

function participant(i: number, over: Partial<ParticipantDto> = {}): ParticipantDto {
  const positions = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
  return {
    puuid: `p${i}`,
    participantId: i,
    championId: i,
    championName: `Champ${i}`,
    teamId: i <= 5 ? 100 : 200,
    teamPosition: positions[(i - 1) % 5],
    individualPosition: positions[(i - 1) % 5],
    kills: 0,
    deaths: 0,
    assists: 0,
    win: i <= 5,
    totalMinionsKilled: 0,
    goldEarned: 0,
    totalDamageDealtToChampions: 0,
    visionScore: 0,
    ...over,
  };
}

const match: MatchDto = {
  metadata: { dataVersion: "2", matchId: "EUW1_1", participants: [] },
  info: {
    gameCreation: 0,
    gameDuration: 1800,
    gameId: 1,
    gameMode: "CLASSIC",
    gameName: "",
    gameStartTimestamp: 0,
    gameType: "MATCHED_GAME",
    gameVersion: "16.24",
    mapId: 11,
    platformId: "EUW1",
    queueId: 420,
    participants: Array.from({ length: 10 }, (_, k) =>
      participant(k + 1, k === 3
        ? {
            championName: "Ezreal",
            challenges: { teamDamagePercentage: 0.31, killParticipation: 0.6, laneMinionsFirst10Minutes: 78 },
            item0: 3508,
            item1: 0,
            item6: 3363,
            visionWardsBoughtInGame: 2,
          }
        : {})
    ),
  },
};

function frame(minute: number, me: [number, number, number], opp: [number, number, number], events: MatchTimelineDto["info"]["frames"][number]["events"] = []) {
  const pf: Record<string, { minionsKilled: number; jungleMinionsKilled: number; totalGold: number; xp: number }> = {};
  for (let i = 1; i <= 10; i++) pf[String(i)] = { minionsKilled: 0, jungleMinionsKilled: 0, totalGold: 0, xp: 0 };
  pf["4"] = { minionsKilled: me[0], jungleMinionsKilled: 0, totalGold: me[1], xp: me[2] };
  pf["9"] = { minionsKilled: opp[0], jungleMinionsKilled: 0, totalGold: opp[1], xp: opp[2] };
  return { timestamp: minute * 60_000 + 20, participantFrames: pf, events };
}

const timeline: MatchTimelineDto = {
  metadata: { matchId: "EUW1_1", participants: Array.from({ length: 10 }, (_, k) => `p${k + 1}`) },
  info: {
    frameInterval: 60_000,
    frames: [
      frame(0, [0, 500, 0], [0, 500, 0]),
      frame(8, [60, 3000, 3000], [55, 2800, 2900], [
        { type: "CHAMPION_KILL", timestamp: 7 * 60_000, victimId: 4, killerId: 7, position: { x: 10000, y: 1000 } },
      ]),
      frame(10, [80, 4000, 4000], [70, 3700, 3800]),
      frame(15, [120, 6200, 7000], [105, 5500, 6600], [
        { type: "ITEM_PURCHASED", timestamp: 14 * 60_000, participantId: 4, itemId: 3508 },
      ]),
      frame(20, [160, 8000, 9000], [150, 7600, 8800], [
        { type: "CHAMPION_KILL", timestamp: 16 * 60_000, victimId: 4, killerId: 9 },
      ]),
    ],
  },
};

describe("extendedParticipantFields", () => {
  it("maps challenges, items and the lane opponent", () => {
    const f = extendedParticipantFields(match.info.participants[3], match);
    expect(f.damageShare).toBe(0.31);
    expect(f.laneCsAt10).toBe(78);
    expect(f.items).toEqual([3508, 3363]);
    expect(f.controlWards).toBe(2);
    expect(f.opponentChampionName).toBe("Champ9");
    expect(f.enemySupportChampionName).toBe("Champ10");
    expect(f.allySupportChampionName).toBe("Champ5");
  });
});

describe("computeLaningStats", () => {
  it("reads cs/gold/xp at 10 and 15 and diffs vs the lane opponent", () => {
    const s = computeLaningStats(timeline, match, "p4", new Set([3508]))!;
    expect(s.csAt10).toBe(80);
    expect(s.csAt15).toBe(120);
    expect(s.csDiffAt15).toBe(15);
    expect(s.goldDiffAt15).toBe(700);
    expect(s.xpDiffAt15).toBe(400);
  });

  it("counts only deaths before 15 and names the killer", () => {
    const s = computeLaningStats(timeline, match, "p4", null)!;
    expect(s.deathsBefore15).toBe(1);
    expect(s.earlyDeaths[0]).toMatchObject({ t: 420, killer: "Champ7" });
    expect(s.firstItemAt).toBeNull();
  });

  it("times the first completed item", () => {
    expect(computeLaningStats(timeline, match, "p4", new Set([3508]))!.firstItemAt).toBe(840);
  });

  it("returns null for games without a 15 minute frame", () => {
    const short = { ...timeline, info: { ...timeline.info, frames: timeline.info.frames.slice(0, 3) } };
    expect(computeLaningStats(short, match, "p4", null)).toBeNull();
  });
});

function game(over: Partial<LastHopeGame> = {}): LastHopeGame {
  return {
    participantId: Math.random().toString(36),
    riotMatchId: "x",
    matchRowId: "m",
    gameStartAt: new Date(),
    gameDuration: 1800,
    queueId: 420,
    win: true,
    championId: 81,
    championName: "Ezreal",
    teamPosition: "BOTTOM",
    kills: 5,
    deaths: 2,
    assists: 5,
    cs: 240,
    visionScore: 21,
    damageShare: 0.3,
    killParticipation: 0.5,
    timeSpentDead: 60,
    laneCsAt10: 70,
    controlWards: 1,
    soloKills: 0,
    opponentChampionId: 119,
    opponentChampionName: "Draven",
    enemySupportChampionName: "Thresh",
    allySupportChampionName: "Lulu",
    laning: { csAt10: 80, csAt15: 120, csDiffAt15: 10, goldDiffAt15: 600, xpDiffAt15: 0, deathsBefore15: 0, firstItemAt: 800 },
    startHourLocal: 20,
    review: null,
    ...over,
  };
}

describe("Last Hope stats", () => {
  it("averages per-minute stats and prefers timeline CS@10", () => {
    const a = averages([game(), game({ cs: 210, win: false, laning: null })]);
    expect(a.csPerMin).toBeCloseTo(7.5);
    expect(a.csAt10).toBe(75); // 80 (timeline) and 70 (challenge fallback)
    expect(a.winrate).toBe(50);
    expect(a.laningGames).toBe(1);
  });

  it("splits losses by lane state at 15", () => {
    const l = laneVsGame([
      game({ win: false }),
      game({ win: false, laning: { ...game().laning!, goldDiffAt15: -900 } }),
      game({ win: true, laning: { ...game().laning!, goldDiffAt15: 100 } }),
      game({ laning: null }),
    ]);
    expect(l.ahead).toEqual({ wins: 0, losses: 1 });
    expect(l.behind).toEqual({ wins: 0, losses: 1 });
    expect(l.even).toEqual({ wins: 1, losses: 0 });
  });

  it("groups by opponent, most played first", () => {
    const rows = groupBy(
      [game(), game({ opponentChampionName: "Jinx" }), game(), game({ opponentChampionName: null })],
      (g) => g.opponentChampionName
    );
    expect(rows.map((r) => [r.key, r.games])).toEqual([
      ["Draven", 2],
      ["Jinx", 1],
    ]);
  });

  it("scores goals per game and on average", () => {
    const p = goalProgress({ metric: "csAt10", comparator: "gte", target: 75 }, [
      game(),
      game({ laning: null, laneCsAt10: 60 }),
    ]);
    expect(p).toMatchObject({ games: 2, hits: 1, hitRate: 50, average: 70, onTrack: false });
  });

  it("treats after-midnight games as late for the start-hour goal", () => {
    expect(metricValue(game({ startHourLocal: 1 }), "gameStartHour")).toBe(25);
    const p = goalProgress({ metric: "gameStartHour", comparator: "lte", target: 23 }, [
      game({ startHourLocal: 22 }),
      game({ startHourLocal: 1 }),
    ]);
    expect(p.hits).toBe(1);
  });

  it("counts review tags with W/L", () => {
    const t = tagSummary([
      game({ review: { tags: ["Died to gank"], note: null } }),
      game({ win: false, review: { tags: ["Died to gank", "Tilted"], note: null } }),
    ]);
    expect(t[0]).toEqual({ tag: "Died to gank", tone: "negative", count: 2, wins: 1, losses: 1 });
  });

  it("summarises reviews: focus, strength and recent notes", () => {
    const r = reviewSummary([
      game({ review: { tags: ["Died to gank", "Won lane"], note: "Ward river at 2:50" } }),
      game({ review: { tags: ["Died to gank"], note: null } }),
      game({ review: null }),
      game({ review: { tags: ["Stayed calm"], note: null } }),
    ]);
    expect(r.reviewed).toBe(3);
    expect(r.focus).toEqual({ tag: "Died to gank", count: 2, of: 3 });
    expect(r.strength?.count).toBe(1);
    expect(r.notes.map((n) => n.note)).toEqual(["Ward river at 2:50"]);
  });

  it("scores 50 for an exactly-average game and ignores the result", () => {
    const b = TIER_BENCHMARKS.EMERALD;
    const avgGame = game({
      gameDuration: 1800,
      cs: b.csPerMin * 30,
      visionScore: b.visionPerMin * 30,
      deaths: b.deaths,
      timeSpentDead: b.timeDead,
      damageShare: 0.25,
      killParticipation: 0.5,
      laneCsAt10: 75,
      laning: { csAt10: 75, csAt15: 110, csDiffAt15: 0, goldDiffAt15: 0, xpDiffAt15: 0, deathsBefore15: 1, firstItemAt: null },
    });
    const s = performanceScore(avgGame, b);
    expect(s.overall).toBeCloseTo(50);
    expect(s.grade).toBe("B");
    expect(performanceScore({ ...avgGame, win: false }, b).overall).toBeCloseTo(50);
  });

  it("rewards a stomp and still scores without laning data", () => {
    const b = TIER_BENCHMARKS.EMERALD;
    const stomp = performanceScore(game({ cs: 300, deaths: 1, damageShare: 0.38, killParticipation: 0.7 }), b);
    expect(stomp.overall).toBeGreaterThan(65);
    const noLane = performanceScore(game({ laning: null, laneCsAt10: null }), b);
    expect(noLane.pillars.lane).toBeNull();
    expect(noLane.overall).toBeGreaterThan(0);
  });
});
