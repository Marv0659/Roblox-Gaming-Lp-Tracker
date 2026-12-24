import { afterEach, describe, expect, it, vi } from "vitest";
import { getSessionWindow } from "@/lib/session-recap";

afterEach(() => vi.useRealTimers());

describe("getSessionWindow", () => {
  it("today starts at Stockholm midnight whatever the server time zone", () => {
    vi.useFakeTimers({ now: new Date("2026-07-14T22:30:00Z") }); // 00:30 on 15 July in Stockholm
    expect(getSessionWindow("today").start.toISOString()).toBe("2026-07-14T22:00:00.000Z");
  });
});
