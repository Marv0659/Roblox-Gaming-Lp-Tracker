import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { computeThrone, reignTime, startCertainty, startDay, throneTime, type ThroneSnapshot } from "@/lib/throne";

const SOLO = "RANKED_SOLO_5x5";
const FLEX = "RANKED_FLEX_SR";
const NOW = new Date("2026-12-24T12:00:00Z");

/** All ranks are Gold IV, so only the LP matters. */
function snap(trackedPlayerId: string, at: string, leaguePoints: number, queueType = SOLO): ThroneSnapshot {
  return { trackedPlayerId, createdAt: new Date(at), leaguePoints, queueType, tier: "GOLD", rank: "IV" };
}
const run = (snapshots: ThroneSnapshot[], now = NOW) => computeThrone(snapshots, SOLO, now);
const who = (snapshots: ThroneSnapshot[]) => run(snapshots).reigns.map((r) => [r.playerId, r.how]);

const start = [snap("ma", "2026-03-15T12:00:00Z", 50), snap("fi", "2026-03-15T12:05:00Z", 30)];

describe("computeThrone", () => {
  it("has no throne without snapshots in the queue", () => {
    expect(run([snap("ma", "2026-03-15T12:00:00Z", 50, FLEX)])).toEqual({ reigns: [], totals: [], next: null, closest: null });
  });

  it("does not count players being added in the first day as takeovers", () => {
    const t = run([
      snap("a", "2026-03-15T12:00:00Z", 10),
      snap("b", "2026-03-15T12:20:00Z", 20),
      snap("ma", "2026-03-15T13:10:00Z", 30),
    ]);
    expect(t.reigns).toHaveLength(1);
    expect(t.reigns[0]).toMatchObject({ playerId: "ma", how: "start", from: new Date("2026-03-15T13:10:00Z"), to: null });
  });

  it("records a takeover, who lost it, and the time each player held it", () => {
    const t = run([...start, snap("fi", "2026-04-14T12:00:00Z", 60), snap("ma", "2026-04-24T12:00:00Z", 80)]);
    expect(t.reigns.map((r) => [r.playerId, r.how, throneTime(r.ms)])).toEqual([
      ["ma", "start", "30 days"],
      ["fi", "takeover", "10 days"],
      ["ma", "takeover", "244 days"],
    ]);
    expect(t.reigns[0].to).toEqual(t.reigns[1].from);
    expect(t.totals.map((x) => [x.playerId, throneTime(x.ms), x.reigns])).toEqual([["ma", "274 days", 2], ["fi", "10 days", 1]]);
  });

  it("also dethrones a holder who drops below someone", () => {
    expect(who([...start, snap("ma", "2026-04-14T12:00:00Z", 10)])).toEqual([["ma", "start"], ["fi", "takeover"]]);
  });

  it("keeps the holder on a tie", () => {
    const t = run([...start, snap("fi", "2026-04-14T12:00:00Z", 50)]);
    expect(t.reigns).toHaveLength(1);
    expect(t.next).toEqual({ playerId: "fi", gap: 0 });
  });

  it("calls a late arrival with a better rank an arrival, not a takeover", () => {
    const t = run([...start, snap("new", "2026-04-05T12:00:00Z", 90)]);
    expect(t.reigns[1]).toMatchObject({ playerId: "new", how: "arrival", notBefore: null });
    expect(who([...start, snap("new", "2026-04-05T12:00:00Z", 40), snap("new", "2026-04-09T12:00:00Z", 90)])[1]).toEqual(["new", "takeover"]);
  });

  it("ignores a lead that only exists halfway through a sync round", () => {
    const t = run([...start, snap("fi", "2026-04-14T12:00:00Z", 60), snap("ma", "2026-04-14T12:10:00Z", 90)]);
    expect(t.reigns).toHaveLength(1);
    expect(t.closest).toMatchObject({ playerId: "fi", gap: 20 });
  });

  it("shows a brand new lead right away", () => {
    const t = run([...start, snap("fi", "2026-12-24T11:58:00Z", 60)]);
    expect(t.reigns.at(-1)).toMatchObject({ playerId: "fi", how: "takeover" });
  });

  it("remembers the last time the old ranks were checked, in either queue", () => {
    const takeover = snap("fi", "2026-04-14T12:00:00Z", 60);
    expect(run([...start, takeover]).reigns[1].notBefore).toEqual(new Date("2026-03-15T12:05:00Z"));
    expect(run([...start, snap("fi", "2026-04-13T20:00:00Z", 5, FLEX), takeover]).reigns[1].notBefore).toEqual(
      new Date("2026-04-13T20:00:00Z")
    );
  });

  it("never dates a takeover before the reign it ended", () => {
    const t = run([...start, snap("ma", "2026-04-14T12:00:00Z", 10), snap("ma", "2026-04-20T12:00:00Z", 5), snap("new", "2026-05-01T12:00:00Z", 90), snap("fi", "2026-06-01T12:00:00Z", 95)]);
    expect(t.reigns.map((r) => r.playerId)).toEqual(["ma", "fi", "new", "fi"]);
    expect(t.reigns[3].notBefore).toEqual(new Date("2026-05-01T12:00:00Z"));
  });

  it("only looks for the closest call in the current reign", () => {
    const t = run([
      ...start,
      snap("fi", "2026-04-01T12:00:00Z", 49),
      snap("fi", "2026-04-14T12:00:00Z", 90),
      snap("ma", "2026-05-01T12:00:00Z", 78),
      snap("ma", "2026-05-02T12:00:00Z", 20),
    ]);
    expect(t.closest).toEqual({ playerId: "ma", gap: 12, at: new Date("2026-05-01T12:00:00Z") });
    expect(t.next).toEqual({ playerId: "ma", gap: 70 });
  });
});

describe("wording", () => {
  const reign = (from: string, notBefore: string | null) => ({ from: new Date(from), notBefore: notBefore ? new Date(notBefore) : null });

  it("is only exact when the change was caught on the same Danish day", () => {
    expect(startDay(reign("2026-04-14T20:00:00Z", "2026-04-13T22:30:00Z"), NOW)).toBe("on 14 April");
    expect(startDay(reign("2026-04-14T20:00:00Z", "2026-04-13T21:30:00Z"), NOW)).toBe("around 14 April");
    expect(startDay(reign("2026-04-14T20:00:00Z", "2026-04-01T20:00:00Z"), NOW)).toBe("by 14 April");
    expect(startDay(reign("2026-12-24T10:00:00Z", null), NOW)).toBe("today");
    expect(startDay(reign("2026-12-24T10:00:00Z", "2026-12-22T10:00:00Z"), NOW)).toBe("around 24 December");
  });

  it("writes lengths in whole hours or days, and admits when they are rough", () => {
    expect([throneTime(60_000), throneTime(3_600_000), throneTime(47 * 3_600_000)]).toEqual(["less than an hour", "1 hour", "1 day"]);
    const [first, second] = run([...start, snap("fi", "2026-04-14T12:00:00Z", 60)]).reigns;
    expect(startCertainty(second)).toBe("by");
    expect(reignTime(first, second)).toBe("about 30 days");
    expect(reignTime(second)).toBe("at least 254 days");
  });
});
