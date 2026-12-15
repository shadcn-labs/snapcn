import { describe, expect, it } from "vitest";
import {
  caretOn,
  promptCloseupDuration,
  typedAt,
  typingSchedule,
} from "../index";

const REF = "Build a synthesizer app";

describe("prompt-closeup", () => {
  it("reproduces the reference keystrokes", () => {
    const keys = typingSchedule(REF);
    // "Build " at 7, "a " at 16, then one char per ceil(k · 1.8) from 24.
    expect(keys.slice(0, 6)).toEqual([7, 7, 7, 7, 7, 7]);
    expect(keys.slice(6, 8)).toEqual([16, 16]);
    expect(keys.slice(8)).toEqual([
      24, 26, 28, 30, 32, 33, 35, 37, 39, 41, 42, 44, 46, 48, 50,
    ]);
  });
  it("lasts 68 frames for the reference, 69 for the default copy", () => {
    expect(promptCloseupDuration(REF)).toBe(68);
    expect(promptCloseupDuration()).toBe(69);
  });
  it("types any length, monotonically", () => {
    const long = "x ".repeat(80).trim();
    const keys = typingSchedule(long);
    expect(keys).toHaveLength(long.length);
    for (let i = 1; i < keys.length; i++) {
      expect(keys[i]).toBeGreaterThanOrEqual(keys[i - 1] ?? 0);
    }
    expect(typingSchedule("")).toEqual([]);
    expect(typingSchedule("Hi")).toEqual([7, 7]);
  });
  it("counts typed chars and blinks the caret off 15 frames after the last key", () => {
    const keys = typingSchedule(REF);
    expect(typedAt(keys, 6)).toBe(0);
    expect(typedAt(keys, 7)).toBe(6);
    expect(typedAt(keys, 50)).toBe(23);
    expect(caretOn(keys, 6)).toBe(false);
    expect(caretOn(keys, 64)).toBe(true);
    expect(caretOn(keys, 65)).toBe(false);
  });
});
