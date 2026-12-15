import { describe, expect, it } from "vitest";
import { DURATION } from "../data";
import {
  entryAt,
  expIn,
  layoutLine,
  schedule,
  shareSwapDuration,
} from "../index";

describe("share-swap", () => {
  it("keeps the reference beats with the reference copy", () => {
    const s = schedule(3, 2);
    expect(s.swap).toBeCloseTo(45, 2);
    expect(s.pressAt).toBeCloseTo(76, 1);
    expect(shareSwapDuration()).toBe(DURATION);
  });
  it("staggers extra words past the measured ones", () => {
    const list = [
      { at: 0, frames: 10, from: 50 },
      { at: 5, frames: 12, from: 40 },
    ];
    expect(entryAt(list, 1, 4)).toEqual(list[1]);
    expect(entryAt(list, 3, 4)).toEqual({ at: 13, frames: 12, from: 40 });
  });
  it("lengthens with longer endings and holds", () => {
    expect(shareSwapDuration(5, 4)).toBeGreaterThan(DURATION);
    expect(shareSwapDuration(3, 2, 35.01, 41.25)).toBe(DURATION + 30);
    expect(shareSwapDuration(3, 2, 35.01, 11.25, 2)).toBe(54);
  });
  it("centres the line and opens the slot in place of a space", () => {
    const a = layoutLine([100, 50], 10);
    expect(a.lefts).toEqual([-80, 30]);
    const b = layoutLine([100, 50], 10, 1, 40);
    expect(b.total).toBe(190);
    expect(b.lefts).toEqual([-95, 45]);
    expect(b.pill).toBe(25);
  });
  it("eases in exponentially, reaching 1 at the end", () => {
    expect(expIn(0, 0, 10, 0.4)).toBe(0);
    expect(expIn(10, 0, 10, 0.4)).toBeCloseTo(1, 9);
    expect(expIn(5, 0, 10, 0.4)).toBeLessThan(0.5);
  });
});
