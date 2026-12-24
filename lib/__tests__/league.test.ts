import { describe, expect, it } from "vitest";
import {
  divisionIndex,
  FLEX_QUEUE,
  isRankedQueueId,
  isRemake,
  QUEUE_TYPE_BY_ID,
  queueShortLabel,
  RANKED_QUEUE_ID_BY_TYPE,
  RANKED_QUEUE_IDS,
  SOLO_QUEUE,
  tierIndex,
  TIERS,
} from "@/lib/league";

describe("ranks", () => {
  it("orders tiers and divisions, and rejects anything else", () => {
    expect(tierIndex("IRON")).toBe(0);
    expect(tierIndex("CHALLENGER")).toBe(TIERS.length - 1);
    expect(tierIndex("MASTER")).toBeGreaterThan(tierIndex("DIAMOND"));
    for (const odd of ["", "iron", "UNRANKED", "toString", "constructor", null, undefined]) expect(tierIndex(odd)).toBe(-1);
    expect(["IV", "III", "II", "I", ""].map(divisionIndex)).toEqual([0, 1, 2, 3, 4]);
    expect(divisionIndex("V")).toBe(-1);
  });
});

describe("queues", () => {
  it("maps both ways and knows which games are ranked", () => {
    for (const id of RANKED_QUEUE_IDS) expect(RANKED_QUEUE_ID_BY_TYPE[QUEUE_TYPE_BY_ID[id]]).toBe(id);
    expect(QUEUE_TYPE_BY_ID[420]).toBe(SOLO_QUEUE);
    expect(QUEUE_TYPE_BY_ID[440]).toBe(FLEX_QUEUE);
    expect([420, 440, 450, 0].map(isRankedQueueId)).toEqual([true, true, false, false]);
    expect([420, 440].map(queueShortLabel)).toEqual(["Solo", "Flex"]);
  });
});

describe("isRemake", () => {
  it("uses Riot's flag when the row has it, and the length either way", () => {
    expect(isRemake({ gameDuration: 180 })).toBe(true);
    expect(isRemake({ gameDuration: 209 })).toBe(true);
    expect(isRemake({ gameDuration: 210 })).toBe(false);
    expect(isRemake({ gameDuration: 900, earlySurrender: true })).toBe(true);
    expect(isRemake({ gameDuration: 900, earlySurrender: false })).toBe(false);
    expect(isRemake({ gameDuration: 900, earlySurrender: null })).toBe(false);
  });
});
