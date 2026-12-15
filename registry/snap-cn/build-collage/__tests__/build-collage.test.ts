import { describe, expect, it } from "vitest";
import { buildCollageConfig } from "../config";
import { FOLD, LABELS, PILL_ZOOM, SLOTS, STATUS } from "../data";
import {
  assignImages,
  buildCollageDuration,
  charRank,
  dotY,
  sample,
  shimmerEdge,
  slotBox,
  sourceFrame,
  typed,
} from "../index";

describe("build-collage", () => {
  it("plays the recording 1:1 at the default knobs", () => {
    for (let f = 0; f <= 144; f++) expect(sourceFrame(f)).toBeCloseTo(f, 9);
    expect(buildCollageDuration()).toBe(145);
    expect(buildCollageConfig.durationInFrames).toBe(buildCollageDuration());
  });
  it("stretches the pull-back, the fold and the hold, and never runs backwards", () => {
    expect(sourceFrame(44, 44)).toBeCloseTo(22, 9);
    expect(sourceFrame(80, 22, 80)).toBeCloseTo(FOLD, 9);
    expect(buildCollageDuration(22, 56, 80)).toBe(185);
    for (const knobs of [
      [10, 30, 10],
      [40, 90, 120],
    ] as const) {
      const n = buildCollageDuration(...knobs);
      for (let f = 1; f < n; f++) {
        expect(sourceFrame(f, ...knobs)).toBeGreaterThan(
          sourceFrame(f - 1, ...knobs),
        );
      }
      expect(sourceFrame(n - 1, ...knobs)).toBeCloseTo(144, 9);
    }
  });
  it("samples tables linearly and holds both ends", () => {
    expect(sample([0, 10], 0.25)).toBe(2.5);
    expect(sample([0, 10], -3)).toBe(0);
    expect(sample([0, 10], 9)).toBe(10);
  });
  it("lays out any number of pictures", () => {
    expect(assignImages(4, 9).map((c) => c.image)).toEqual([
      0, 1, 2, 3, 0, 1, 2, 3, 0,
    ]);
    const many = assignImages(14, 9);
    expect(many).toHaveLength(14);
    expect(new Set(many.map((c) => c.image)).size).toBe(14);
    expect(many.filter((c) => c.ring === 1)).toHaveLength(5);
    expect(assignImages(0, 9)).toHaveLength(9);
  });
  it("puts every card on its measured path when drift is 1", () => {
    for (const slot of SLOTS) {
      const mid = Math.floor(slot.cx.length / 2);
      const b = slotBox(slot, slot.from + mid);
      expect(b.cx).toBeCloseTo(slot.cx[mid] ?? 0, 6);
      expect(b.cy).toBeCloseTo(slot.cy[mid] ?? 0, 6);
      expect(b.w).toBeCloseTo(slot.w[mid] ?? 0, 6);
    }
  });
  it("holds cards where they sit at the fold when drift is 0", () => {
    const slot = SLOTS[0];
    if (!slot) throw new Error("no slots");
    const a = slotBox(slot, 20, 0, 0);
    const b = slotBox(slot, 140, 0, 0);
    expect(a.cx).toBeCloseTo(b.cx, 6);
    expect(a.cy).toBeCloseTo(b.cy, 6);
  });
  it("types a label on and off in a shuffled order, every character once", () => {
    const ranks = Array.from({ length: 6 }, (_, i) => charRank(3, i, 6));
    expect([...ranks].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(typed(4, 1, 0, 1, 40).some(Boolean)).toBe(false);
    expect(typed(4, 1, 20, 1, 40).every(Boolean)).toBe(true);
    expect(typed(4, 1, 40, 1, 40).some(Boolean)).toBe(false);
  });
  it("hangs every attached label off a real card", () => {
    for (const l of LABELS) {
      if (l.slot === undefined) expect(l.cx?.length).toBe(l.to - l.from + 1);
      else expect(SLOTS[l.slot]).toBeDefined();
    }
  });
  it("loops the shimmer and bounces the dots inside their measured range", () => {
    const span = STATUS.shimmer.span / STATUS.shimmer.speed;
    expect(shimmerEdge(3)).toBeCloseTo(shimmerEdge(3 + span), 6);
    for (let s = FOLD; s < FOLD + 40; s += 0.5) {
      const e = shimmerEdge(s - FOLD);
      expect(e).toBeGreaterThanOrEqual(STATUS.shimmer.start);
      expect(e).toBeLessThan(STATUS.shimmer.start + STATUS.shimmer.span);
      const y = dotY(s, 1);
      expect(y).toBeGreaterThanOrEqual(
        STATUS.dots.mid - STATUS.dots.amp - 1e-9,
      );
      expect(y).toBeLessThanOrEqual(STATUS.dots.mid + STATUS.dots.amp + 1e-9);
    }
  });
  it("pulls the composer back from close up and settles at 1", () => {
    expect(PILL_ZOOM[0]).toBeGreaterThan(1.8);
    for (let i = 1; i < PILL_ZOOM.length; i++) {
      expect(PILL_ZOOM[i]).toBeLessThanOrEqual(PILL_ZOOM[i - 1] ?? 0);
    }
    expect(PILL_ZOOM[30]).toBe(1);
  });
});
