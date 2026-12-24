import { describe, expect, it } from "vitest";
import { decode, encode } from "@/lib/cache";

describe("what the cache stores", () => {
  it("gives back Dates, Maps, Sets and infinite numbers as they were", () => {
    const value = {
      at: new Date("2026-03-01T12:30:00Z"),
      byPlayer: new Map([["a", [{ at: new Date("2026-01-02T00:00:00Z"), wins: 3 }]]]),
      seen: new Set(["x"]),
      best: -Infinity,
      nothing: null,
      text: "2026-03-01T12:30:00.000Z",
    };
    expect(decode(encode(value))).toStrictEqual(value);
  });

  it("copes with no result at all", () => {
    expect(decode(encode(null))).toBeNull();
  });
});
