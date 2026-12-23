import { describe, expect, it } from "vitest";
import { chromaTrailConfig } from "../config";
import {
  echoesAt,
  FADE,
  glide,
  offsetAt,
  schedule,
  shutterAt,
  type WordMove,
} from "../index";

const enter: WordMove = {
  settle: 24,
  from: 2,
  to: 0,
  leaveAt: Number.POSITIVE_INFINITY,
};

describe("chroma-trail", () => {
  it("glides from 0 to 1 without overshooting", () => {
    expect(glide(-1)).toBe(0);
    expect(glide(2)).toBeCloseTo(1, 9);
    for (let x = 0; x < 1; x += 0.05)
      expect(glide(x + 0.05)).toBeGreaterThan(glide(x));
  });

  it("puts every word where the recording has it", () => {
    // em from rest, `Build` on source frames 0, 1, 3 and 9 (24fps), px / 31.23
    const measured = { 0: 1.47, 1: 1.16, 3: 0.77, 9: 0.21 };
    for (const [k, x] of Object.entries(measured))
      expect(offsetAt(Number(k) * 1.25, enter)).toBeCloseTo(x, 1);
  });

  it("is still, sharp and clean once it has landed", () => {
    const rest = 24 + 12;
    expect(offsetAt(rest, enter)).toBe(0);
    expect(shutterAt(rest, enter)).toEqual([0]);
    expect(echoesAt(rest, enter, 1)).toEqual([]);
    expect(echoesAt(5, enter, 0)).toEqual([]);
  });

  it("smears behind the word, near ink first, and longer when asked", () => {
    const now = offsetAt(5, enter);
    const e = echoesAt(5, enter, 1);
    expect(e.every((q) => q.x >= now)).toBe(true);
    expect(e[0]?.near).toBeGreaterThan(e.at(-1)?.near ?? 1);
    expect(e[0]?.far).toBeLessThan(e[Math.floor(e.length / 2)]?.far ?? 0);
    const reach = (trail: number, age: number) =>
      (echoesAt(age, enter, trail).at(-1)?.x ?? 0) - offsetAt(age, enter);
    expect(reach(2, 14)).toBeGreaterThan(reach(1, 14));
  });

  it("keeps the line on screen until the exit and ends on an empty frame", () => {
    const d = chromaTrailConfig.controls;
    const { cues, leave } = schedule(4, 6, 3.75, Number(d.hold?.default));
    expect(cues).toEqual([6, 9.75, 13.5, 17.25]);
    expect(leave + 1.08 + FADE).toBeLessThanOrEqual(
      chromaTrailConfig.durationInFrames - 1,
    );
  });
});
