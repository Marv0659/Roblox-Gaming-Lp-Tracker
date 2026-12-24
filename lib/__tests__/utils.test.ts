import { describe, expect, it } from "vitest";
import { appHour, formatDate, formatDateTime, formatNumber, formatShortDate, startOfAppDay } from "@/lib/utils";

describe("pinned formatters", () => {
  it("formats numbers the same everywhere", () => {
    expect(formatNumber(18876)).toBe("18,876");
  });

  it("formats dates in the app time zone", () => {
    // 23:30 UTC on 29 Sep is already 30 Sep in Copenhagen (UTC+2).
    const d = new Date("2026-09-29T23:30:00Z");
    expect(formatDate(d)).toBe("30-09-2026");
    expect(formatDateTime(d)).toBe("30-09-2026, 01:30");
    expect(formatShortDate(d)).toBe("30 Sep");
  });
});

describe("app time zone helpers (Europe/Copenhagen)", () => {
  const start = (iso: string) => startOfAppDay(new Date(iso)).toISOString();

  it("hour of day follows DST", () => {
    expect(appHour(new Date("2026-01-15T22:30:00Z"))).toBe(23);
    expect(appHour(new Date("2026-07-15T22:30:00Z"))).toBe(0);
  });

  it("day starts at local midnight in winter and summer", () => {
    expect(start("2026-01-15T12:00:00Z")).toBe("2026-01-14T23:00:00.000Z");
    expect(start("2026-07-15T12:00:00Z")).toBe("2026-07-14T22:00:00.000Z");
    // Just after local midnight, still the previous day in UTC.
    expect(start("2026-07-14T22:00:30Z")).toBe("2026-07-14T22:00:00.000Z");
  });

  it("is correct on the days the clock changes", () => {
    expect(start("2026-03-29T20:00:00Z")).toBe("2026-03-28T23:00:00.000Z");
    expect(start("2026-10-25T20:00:00Z")).toBe("2026-10-24T22:00:00.000Z");
  });
});
