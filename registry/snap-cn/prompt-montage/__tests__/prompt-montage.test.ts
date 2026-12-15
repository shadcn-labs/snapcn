import { describe, expect, it } from "vitest";
import {
  ARCH,
  ARCH_SLOTS,
  BOWL,
  BOWL_SLOTS,
  DEFAULT_SHOTS,
  REST_FRAME,
} from "../data";
import {
  countAt,
  progress,
  promptMontageDuration,
  slotAt,
  typedCount,
} from "../index";

describe("prompt-montage", () => {
  it("runs the two default shots back to back", () => {
    expect(promptMontageDuration()).toBe(106);
    expect(DEFAULT_SHOTS.map((s) => s.duration)).toEqual([45, 61]);
  });
  it("measures every path from the rest frame", () => {
    expect(progress(BOWL, REST_FRAME, 45)).toBeCloseTo(0, 6);
    expect(progress(ARCH, REST_FRAME, 61)).toBeCloseTo(0, 6);
    // the stream only ever moves forward
    for (let t = 1; t < 45; t++)
      expect(progress(BOWL, t, 45)).toBeGreaterThan(progress(BOWL, t - 1, 45));
  });
  it("carries a slot on in a straight line past its fitted range", () => {
    for (const s of [...BOWL_SLOTS, ...ARCH_SLOTS]) {
      const [x0, y0] = slotAt(s, s.hi);
      const [x1, y1] = slotAt(s, s.hi + 0.1);
      const [x2, y2] = slotAt(s, s.hi + 0.2);
      expect(x2 - x1).toBeCloseTo(x1 - x0, 6);
      expect(y2 - y1).toBeCloseTo(y1 - y0, 6);
    }
  });
  it("types from the given count and counts to the end value", () => {
    expect(typedCount("Make an app", 4, 0, 1.5)).toBe(4);
    expect(typedCount("Make an app", 4, 999, 1.5)).toBe(11);
    expect(countAt([650, 890], 0, 10)).toBe(650);
    expect(countAt([650, 890], 1, 10)).toBe(890);
  });
});
