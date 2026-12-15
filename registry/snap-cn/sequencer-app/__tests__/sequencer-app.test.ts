import { describe, expect, it } from "vitest";
import { sequencerAppConfig } from "../config";
import {
  CAM_CLOSEUP,
  CAM_WINDOW,
  CLOSEUP_FRAMES,
  DEFAULT_PATTERN,
  PLAYHEAD,
  WINDOW_FRAMES,
} from "../data";
import {
  at,
  hits,
  lightLevel,
  playheadAt,
  sample,
  schedule,
  sequencerAppDuration,
  swingOffset,
  truncate,
} from "../index";

describe("sequencer-app", () => {
  it("reads hits off a 16-step string", () => {
    expect(hits("x..x...x..x...x.")).toEqual([0, 3, 7, 10, 14]);
    expect(hits("................")).toEqual([]);
    expect(hits("xxxxxxxxxxxxxxxxxxxx")).toHaveLength(16);
  });
  it("schedules hits on a cadence, a list, or the list then the cadence", () => {
    expect(at(6, 0, 0)).toBe(6);
    expect(at(6, 2, 0)).toBe(10);
    expect(at([1, 3], 1, 0)).toBe(3);
    expect(at([1, 3], 3, 0)).toBe(7);
    expect(at(undefined, 1, 12)).toBe(14);
  });
  it("swings only the odd 16ths", () => {
    expect(swingOffset(2, 62)).toBe(0);
    expect(swingOffset(3, 62)).toBeCloseTo(0.24);
    expect(swingOffset(3, 50)).toBe(0);
  });
  it("lights every default hit after it is written", () => {
    const notes = schedule(DEFAULT_PATTERN, 62);
    expect(notes).toHaveLength(21);
    for (const n of notes) expect(n.light).toBeGreaterThan(n.write);
    // The whole pattern is down inside the close-up.
    expect(Math.max(...notes.map((n) => n.write))).toBeLessThan(CLOSEUP_FRAMES);
  });
  it("fades a pad in, then swells it, and holds", () => {
    expect(lightLevel(9, 10)).toEqual({ color: 0, size: 0 });
    expect(lightLevel(10, 10).color).toBeCloseTo(1 / 3);
    expect(lightLevel(12, 10).size).toBe(0);
    expect(lightLevel(40, 10).color).toBe(1);
    expect(lightLevel(40, 10).size).toBeCloseTo(1);
  });
  it("runs the playhead at the measured speed and wraps the bar", () => {
    expect(playheadAt(0, 30, PLAYHEAD.speed)).toBeCloseTo(PLAYHEAD.start);
    // Past step 15.5 it has already looped to just before step 0.
    expect(playheadAt(30 * 7.8, 30, 2)).toBeCloseTo(15.6 + PLAYHEAD.start - 16);
    expect(playheadAt(30, 30, 2)).toBeCloseTo(2 + PLAYHEAD.start);
    expect(playheadAt(30 * 9, 30, 2)).toBeCloseTo(2 + PLAYHEAD.start);
  });
  it("samples camera tables between frames and holds the ends", () => {
    expect(sample([0, 10], 0.5)).toBe(5);
    expect(sample([0, 10], -3)).toBe(0);
    expect(sample([0, 10], 9)).toBe(10);
    expect(CAM_CLOSEUP.s).toHaveLength(CLOSEUP_FRAMES);
    expect(CAM_WINDOW.s).toHaveLength(WINDOW_FRAMES);
  });
  it("truncates with an ellipsis only when it must", () => {
    const w = (s: string) => s.length;
    expect(truncate("short", 10, w)).toBe("short");
    const t = truncate("a much longer subtitle", 10, w);
    expect(t.endsWith("…")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(10);
  });
  it("lasts 81 frames, and each shot on its own", () => {
    expect(sequencerAppDuration()).toBe(sequencerAppConfig.durationInFrames);
    expect(sequencerAppDuration("closeup")).toBe(CLOSEUP_FRAMES);
    expect(sequencerAppDuration("window", 2)).toBe(
      Math.ceil(WINDOW_FRAMES / 2),
    );
  });
});
