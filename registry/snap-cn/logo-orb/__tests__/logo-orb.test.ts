import { describe, expect, it } from "vitest";
import { DEFAULT_TIMING, logoOrbDuration, SPIN, TWIST } from "../data";
import { clocks, eyeOutline, keyed, markScale, slideProgress } from "../index";

describe("logo-orb", () => {
  it("runs the film's 121 frames by default", () => {
    expect(logoOrbDuration()).toBe(121);
    expect(logoOrbDuration({}, 2)).toBe(60);
  });
  it("pops past its settled size and lands on it", () => {
    expect(markScale(-1, -1)).toBeCloseTo(0, 3);
    expect(markScale(13, 13)).toBeCloseTo(1.852, 2);
    expect(markScale(40, 40)).toBeCloseTo(1, 3);
  });
  it("slides through its middle key to the lockup, monotonically", () => {
    expect(slideProgress(13)).toBeCloseTo(0, 3);
    expect(slideProgress(33.005)).toBeCloseTo(0.44975, 3);
    expect(slideProgress(56)).toBeCloseTo(1, 3);
    let prev = -1;
    for (let f = 0; f <= 60; f += 0.25) {
      const p = slideProgress(f);
      expect(p).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = p;
    }
  });
  it("turns the orb once and untwists it", () => {
    expect(keyed(SPIN, 0)).toBe(0);
    expect(keyed(SPIN, 80)).toBe(360);
    expect(keyed(TWIST, 17)).toBeCloseTo(-18.98, 1);
    expect(keyed(TWIST, 40)).toBe(0);
  });
  it("lands words on the middle key, then every wordDelay", () => {
    const c = clocks(0, DEFAULT_TIMING);
    expect(c.word(0)).toBe(33);
    expect(c.word(1)).toBe(37);
  });
  it("keeps the highlight on the disc", () => {
    for (const spin of [0, 90, 180, 270]) {
      for (const [x, y] of eyeOutline({ x: 0.1, y: -0.3, angle: 1 }, spin, 0))
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
});
