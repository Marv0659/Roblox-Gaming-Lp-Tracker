import { describe, expect, it } from "vitest";
import { computeDerivedPlayerStats } from "@/lib/derived-stats";
import type { PlayerDetail } from "@/lib/leaderboard";
import { getQueueRecommendationForPlayer } from "@/lib/queue-recommendation";

const NOON = new Date("2026-07-15T10:00:00Z");

/** Results newest first, one game a day so grind never triggers. */
function player(results: string, lpGained7d: number): PlayerDetail {
  const matches = [...results].map((r, i) => ({
    win: r === "W",
    championName: `Champ${i}`,
    kills: 1,
    deaths: 1,
    assists: 1,
    gameStartAt: new Date(NOON.getTime() - (i + 1) * 24 * 60 * 60 * 1000),
    gameDuration: 1800,
  }));
  const funStats = { ...computeDerivedPlayerStats({ rankSnapshots: [], matches }), lpGained7d };
  return { id: "p", funStats, recentMatches: matches, championTrust: [] } as unknown as PlayerDetail;
}
const reason = (results: string, lp: number, now = NOON) =>
  getQueueRecommendationForPlayer(player(results, lp), now);

const COLD = "LWLLWLLWLL"; // 30%
const HOT = "WWLWWLWWLW"; // 70%

describe("queue recommendation reason", () => {
  it("only claims a falling LP trend when LP fell", () => {
    expect(reason(COLD, 12).recommendationLabel).toBe("NO");
    expect(reason(COLD, 12).shortReason).toBe("Recent form is poor (won 30% of last 10)");
    expect(reason(COLD, 0).shortReason).not.toContain("LP trend");
    expect(reason(COLD, -10).shortReason).toContain("LP trend is down");
  });

  it("only claims LP gains when LP rose", () => {
    expect(reason(HOT, 25).recommendationLabel).toBe("YES");
    expect(reason(HOT, 25).shortReason).toBe("Won 70% of last 10 and gaining LP");
    expect(reason(HOT, -5).shortReason).toBe("Won 70% of last 10");
  });

  it("does not call form bad on a loss streak with a fine win rate", () => {
    expect(reason("LLLLLWWWWWWW", 0).shortReason).toBe("You are on a 5-game loss streak");
  });

  it("late night follows Stockholm time", () => {
    const at = (iso: string) => reason("LLLLLWWWWWWW", 0, new Date(iso)).recommendationLabel;
    expect(at("2026-07-15T21:30:00Z")).toBe("ABSOLUTELY_NOT"); // 23:30 local
    expect(at("2026-07-15T03:30:00Z")).toBe("NO"); // 05:30 local
  });
});
