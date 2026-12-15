import { describe, expect, it } from "vitest";
import { DURATION, PRESS, SCROLL, SLIDE } from "../data";
import {
  chatPublishDuration,
  pressedFill,
  pressScale,
  remaining,
  sample,
  scrollProgress,
  travelled,
} from "../index";

describe("chat-publish", () => {
  it("presses down to the measured depth and comes back to 1", () => {
    expect(pressScale(PRESS.at - 1, PRESS.at, PRESS.hold)).toBe(1);
    expect(pressScale(PRESS.at + PRESS.hold, PRESS.at, PRESS.hold)).toBeCloseTo(
      PRESS.depth,
      3,
    );
    expect(pressScale(PRESS.at + PRESS.hold + 20, PRESS.at, PRESS.hold)).toBe(
      1,
    );
  });
  it("shows the pressed fill only while held, flipped late", () => {
    expect(pressedFill(PRESS.at, PRESS.at, PRESS.hold)).toBe(false);
    expect(pressedFill(PRESS.at + 2, PRESS.at, PRESS.hold)).toBe(true);
    expect(pressedFill(PRESS.at + PRESS.hold + 2, PRESS.at, PRESS.hold)).toBe(
      false,
    );
  });
  it("scrolls one way, from 0 to 1", () => {
    expect(scrollProgress(0)).toBe(0);
    expect(scrollProgress(999)).toBe(1);
    expect(SCROLL[SCROLL.length - 1]).toBe(1);
    for (let f = 0; f < 80; f += 0.25) {
      expect(scrollProgress(f + 0.25)).toBeGreaterThanOrEqual(
        scrollProgress(f) - 1e-9,
      );
    }
  });
  it("samples between entries and holds both ends", () => {
    expect(sample([0, 10], 0.5)).toBe(5);
    expect(sample([0, 10], -3)).toBe(0);
    expect(sample([0, 10], 9)).toBe(10);
  });
  it("splits a move into what's gone and what's left", () => {
    for (const f of [0, 5, 11, 30]) {
      expect(remaining(SLIDE, f) + travelled(SLIDE, f)).toBeCloseTo(
        SLIDE.by,
        9,
      );
    }
    expect(remaining(SLIDE, 999)).toBe(0);
  });
  it("lasts the measured shot, longer for a later press, shorter when faster", () => {
    expect(chatPublishDuration()).toBe(DURATION);
    expect(chatPublishDuration(PRESS.at + 10)).toBe(DURATION + 10);
    expect(chatPublishDuration(PRESS.at, 2)).toBe(Math.ceil(DURATION / 2));
  });
});
