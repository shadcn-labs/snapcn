import { describe, expect, it } from "vitest";
import { brushLetteringConfig } from "../config";
import { GLYPHS } from "../data";
import {
  brushLetteringFrames,
  cut,
  exposure,
  pairUp,
  reachFrom,
  readStrokes,
  setWord,
} from "../index";

const letter = (char: string) => {
  const l = setWord(char).letters[0]?.letter;
  if (!l) throw new Error(`no ${char}`);
  return l;
};

describe("brush-lettering", () => {
  it("has a path for every letter and digit, inside its box", () => {
    for (const char of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
      const points = readStrokes(GLYPHS[char] as string).flat();
      expect(points.length).toBeGreaterThan(10);
      for (const p of points) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
        expect(p.x).toBeGreaterThan(-0.05);
        expect(p.y).toBeGreaterThan(-0.05);
        expect(p.y).toBeLessThan(1.05);
      }
    }
  });

  it("spaces words as wide as the recording's", () => {
    // ink edge to ink edge, px / the 168px cap height
    const measured = {
      PEOPLE: 635,
      SAY: 342,
      ART: 316,
      HAS: 349,
      NO: 225,
      RULES: 524,
    };
    for (const [word, px] of Object.entries(measured))
      expect(Math.abs((setWord(word).width * 168) / px - 1)).toBeLessThan(0.07);
  });

  it("writes lower case, accents and phrases, and keeps other scripts whole", () => {
    expect(setWord("say").width).toBe(setWord("SAY").width);
    expect(setWord("é").letters[0]?.letter.strokes.length).toBe(5);
    expect(setWord("a b").width).toBeGreaterThan(setWord("ab").width + 0.3);
    expect(setWord("日本").letters[0]?.letter.text).toBe("日本");
    expect(setWord("RULES...").dots).toHaveLength(3);
    expect(setWord("...").dots).toHaveLength(3);
    expect(setWord("").letters).toHaveLength(0);
  });

  it("paints a P stem first, then its bowl from the top", () => {
    const p = letter("P");
    const foot = [0, (p.strokes[0]?.length ?? 0) - 1] as [number, number];
    const far = reachFrom(p, foot);
    expect(cut(p.strokes, far, () => 0.9)).toHaveLength(1);
    const bowl = far[1] as number[];
    expect(bowl[0]).toBeLessThan(bowl.at(-1) as number);
    expect(cut(p.strokes, far, () => 9)).toHaveLength(2);
    expect(cut(p.strokes, far, () => -1)).toHaveLength(0);
  });

  it("keeps the recording's exposure sheet", () => {
    // PEOPLE SAY ART HAS NO RULES... / THEYRE WRONG. One drawing is 1/12 s.
    const sheet = exposure([0, 0, 0, 0, 0, 3], 2, { tweens: "2,2,2,1,2" });
    const whole = (word: number) =>
      sheet.findIndex(
        (c) => c[0]?.word === word && !("grow" in c[0]) && !("wipe" in c[0]),
      );
    expect([0, 1, 2, 3, 4, 5].map(whole)).toEqual([2, 6, 10, 13, 15, 18]);
    expect(sheet.slice(18, 23).map((c) => c[0]?.dots)).toEqual([0, 1, 2, 3, 3]);
    expect(sheet.findIndex((c) => c[0]?.word === 6)).toBe(33);
    expect(sheet.findIndex((c) => c[1]?.word === 7)).toBe(37);
  });

  it("pairs each letter with the nearest one in the next word", () => {
    const pair = pairUp(setWord("PEOPLE"), setWord("SAY"));
    const partners = [0, 1, 2, 3, 4, 5].map(pair);
    expect(partners.filter((k) => k >= 0)).toEqual([0, 1, 2]);
    expect(partners[0]).toBe(-1);
    expect(partners[5]).toBe(-1);
  });

  it("matches its config, and always has a length", () => {
    expect(brushLetteringFrames()).toBe(brushLetteringConfig.durationInFrames);
    expect(brushLetteringFrames({}, 60)).toBe(120);
    expect(brushLetteringFrames({ answer: "WATCH THIS." })).toBe(130);
    expect(brushLetteringFrames({ words: "", answer: "" })).toBe(1);
    expect(brushLetteringFrames({ words: ["A B", "C"], answer: "" })).toBe(35);
  });
});
