import { describe, expect, it } from "vitest";
import { getDefaults } from "@/lib/customizer-config";
import { mcpConnectConfig } from "../config";
import {
  DEFAULT_ITEMS,
  DEFAULT_VALUE,
  delays,
  mcpConnectFrames,
  resolveItems,
  typedAt,
} from "../index";

describe("mcp-connect", () => {
  it("previews its whole length, with the copy it ships with", () => {
    expect(mcpConnectConfig.durationInFrames).toBe(mcpConnectFrames());
    const { items, value } = getDefaults(mcpConnectConfig.controls);
    expect(items).toBe(DEFAULT_ITEMS);
    expect(value).toBe(DEFAULT_VALUE);
  });

  it("lasts as long as the recording when it types as much", () => {
    // 14 keys, the last at frame 100; the recording is 5.2s.
    const p = { value: "mcp.sample.io/mcp", prefilled: 3, typeSpeed: 27 / 13 };
    expect(mcpConnectFrames(p)).toBe(156);
    expect(mcpConnectFrames(p, 60)).toBe(312);
    expect(mcpConnectFrames({ ...p, speed: 2 })).toBe(78);
  });

  it("waits for long copy and never pans before the camera has cut in", () => {
    const long = delays({ value: "x".repeat(80) });
    expect(long.typing).toBe(73 + 76 * 2 - 100);
    // The pan starts at 78.93 and the cut is at 61.
    expect(78.93 + delays({ value: "" }).typing).toBeGreaterThan(61);
    expect(delays({ value: "ab", prefilled: 9 }).typing).toBeLessThan(0);
  });

  it("types one key at a time, from what is already there to the end", () => {
    expect(typedAt(61, 15, 3, 2)).toBe(3);
    expect(Math.floor(typedAt(73, 15, 3, 2))).toBe(4);
    expect(Math.floor(typedAt(75, 15, 3, 2))).toBe(5);
    expect(typedAt(500, 15, 3, 2)).toBe(15);
    expect(typedAt(61, 2, 9, 2)).toBe(2);
  });

  it("reads sidebar rows from a string or an array", () => {
    expect(resolveItems(" Home | | Team ").map((i) => i.label)).toEqual([
      "Home",
      "Team",
    ]);
    expect(resolveItems([{ label: "A" }])).toEqual([{ label: "A" }]);
  });
});
