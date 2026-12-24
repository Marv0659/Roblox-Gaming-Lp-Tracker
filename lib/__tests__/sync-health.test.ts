import { describe, expect, it } from "vitest";
import { syncWarning } from "@/lib/sync/health";

const now = new Date("2026-12-24T20:00:00Z"); // 21:00 in Denmark
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

describe("syncWarning", () => {
  it("stays quiet while automatic sync works", () => {
    expect(syncWarning({ lastOk: ago(1), lastRun: ago(1), oldestLog: ago(9000) }, now)).toBeNull();
    // A few failures in a row are not worth a warning.
    expect(syncWarning({ lastOk: ago(59), lastRun: ago(1), oldestLog: ago(9000) }, now)).toBeNull();
  });

  it("stays quiet on a new install", () => {
    expect(syncWarning({ lastOk: null, lastRun: null, oldestLog: null }, now)).toBeNull();
    expect(syncWarning({ lastOk: null, lastRun: null, oldestLog: ago(5) }, now)).toBeNull();
  });

  it("says when it stopped, in Danish time", () => {
    const w = syncWarning({ lastOk: ago(120), lastRun: ago(120), oldestLog: ago(9000) }, now);
    expect(w?.title).toBe("Automatic sync has stopped");
    expect(w?.text).toContain("since today at 19:00.");
    expect(syncWarning({ lastOk: new Date("2026-11-27T10:30:00Z"), lastRun: null, oldestLog: null }, now)?.text).toContain("since 27 November at 11:30.");
  });

  it("tells failing apart from stopped", () => {
    expect(syncWarning({ lastOk: ago(120), lastRun: ago(1), oldestLog: ago(9000) }, now)?.title).toBe("Automatic sync keeps failing");
  });

  it("warns when only manual syncs are left in the log", () => {
    const w = syncWarning({ lastOk: null, lastRun: null, oldestLog: ago(30 * 24 * 60) }, now);
    expect(w?.title).toBe("Automatic sync has stopped");
    expect(w?.text).toContain("since 24 November at 21:00 or longer.");
  });
});
