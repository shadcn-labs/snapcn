"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { parseColor, type SnapCnTheme, useSnapCnTheme } from "@/lib/snap-cn-ui";
import { GLYPHS, MARKS } from "./data";

/**
 * Brush Lettering: words painted by hand, frame by frame. Dabs of ink grow into
 * strokes, the strokes make a word, and before it has dried the word is half
 * wiped and bent into the next one. The last word rests while its dots land,
 * and that is the end, unless you give it an `answer`: then it shrinks back to
 * dabs and two small words in red reply.
 *
 * It is a drawing, not a font. Every character is a path for a flat brush
 * (`data.ts`), and each drawing is painted from scratch: new wobble, new edges,
 * new dry patches. Twelve drawings a second, whatever the video's frame rate.
 *
 * Measured off an 884x490 recording of a stop-motion title. One brush width
 * explains all 31 letters in it (95 to 96% overlap), and the artist's spacing
 * comes close to one rule, `ROOM` below. Lengths are in cap heights throughout.
 */

export interface Point {
  x: number;
  y: number;
}
type Path = Point[];

/** Points along a stroke sit this far apart. */
const STEP = 0.03;
/** Between two letters, the gap averaged over every row they share comes to this… */
const ROOM = 0.125;
/** …where no row counts for more than this. */
const ROOM_CAP = 0.16;
/** Clear space before each dot at the end of a word. */
const DOT_ROOM = 0.075;
/** Two strokes this close are joined, so growth can cross from one to the other. */
const JOINED = 0.22;
/** How far a letter grows in its first drawings: a dab, then most of its strokes. */
const GROW = [0.2, 0.95];
/** How the last word goes: strokes, stubs, dabs, specks. */
const LEAVE = [0.8, 0.5, 0.2, 0.12, 0.08];
/** A reach this short leaves a square dab, not a stroke. */
const DAB = 0.2;
/** The two words of the answer, and how many drawings the second one waits. */
const ANSWER = [
  [0.15, 0.55, 1.3],
  [0.15, 0.6],
] as const;
const ANSWER_LAG = 4;
/** Empty drawings between the last word and the answer. */
const BLANK = 2;
/** How far a half-wiped letter bends onto the one it is turning into, over a whole turn. */
const LEAN = 1.5;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A repeatable random number, 0 to 1, for any list of whole numbers. */
export function rand(...keys: number[]) {
  let h = 0x9e3779b9;
  for (const k of keys) {
    h = Math.imul(h ^ (k | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}
/** The same, bell-shaped around 0 with a spread of 1. */
const bell = (...keys: number[]) =>
  (rand(...keys, 1) + rand(...keys, 2) + rand(...keys, 3) - 1.5) * 2;
/** Smooth noise along a line, -1 to 1. */
const ripple = (x: number, ...keys: number[]) => {
  const i = Math.floor(x);
  const f = x - i;
  return (
    lerp(rand(...keys, i), rand(...keys, i + 1), f * f * (3 - 2 * f)) * 2 - 1
  );
};

const between = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** "10,3 10,53|7,11 28,10" to strokes: a smooth curve through the points, evenly sampled. */
export function readStrokes(source: string): Path[] {
  return source.split("|").map((stroke) => {
    const p = stroke.split(" ").map((pair) => {
      const [x = 0, y = 0] = pair.split(",").map(Number);
      return { x: x / 100, y: y / 100 };
    });
    const at = (i: number) => {
      const [a, b] = [p[0] as Point, p[p.length - 1] as Point];
      if (i < 0) return between(a, p[1] as Point, -1);
      if (i >= p.length) return between(b, p[p.length - 2] as Point, -1);
      return p[i] as Point;
    };
    const fine: Path = [];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      for (let k = 0; k < 16; k++) {
        const t = k / 16;
        const curve = (q: number, r: number, s: number, u: number) =>
          0.5 *
          (2 * r +
            (s - q) * t +
            (2 * q - 5 * r + 4 * s - u) * t * t +
            (3 * r - q - 3 * s + u) * t * t * t);
        fine.push({
          x: curve(a.x, b.x, c.x, d.x),
          y: curve(a.y, b.y, c.y, d.y),
        });
      }
    }
    fine.push(at(p.length - 1));
    return even(fine);
  });
}

/** Resamples a path at `STEP`. */
function even(path: Path): Path {
  let length = 0;
  for (let i = 1; i < path.length; i++)
    length += dist(path[i - 1] as Point, path[i] as Point);
  const n = Math.max(2, Math.ceil(length / STEP));
  const out: Path = [path[0] as Point];
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1] as Point, path[i] as Point];
    const d = dist(a, b);
    while (out.length < n && walked + d >= (length * out.length) / n - 1e-9) {
      out.push(between(a, b, d ? ((length * out.length) / n - walked) / d : 0));
    }
    walked += d;
  }
  out.push(path[path.length - 1] as Point);
  return out;
}

export interface Letter {
  strokes: Path[];
  width: number;
  /** A word the alphabet cannot write is set in a font and inked as one piece. */
  text?: string;
}

const alphabet = new Map<string, Letter>();
/** One character, with any accents that follow it. */
function letterFor(char: string): Letter | undefined {
  const known = alphabet.get(char);
  if (known) return known;
  const [base = "", ...marks] = Array.from(char);
  const source = GLYPHS[base];
  if (!source || marks.some((m) => !MARKS[m])) return undefined;
  const strokes = readStrokes(source);
  const xs = strokes.flat().map((p) => p.x);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const m of marks)
    strokes.push(
      ...readStrokes(MARKS[m] as string).map((s) =>
        s.map((p) => ({ x: p.x + middle, y: p.y })),
      ),
    );
  const letter = { strokes, width: Math.max(...xs) + 0.1 };
  alphabet.set(char, letter);
  return letter;
}

/** The brush's two edges along a path. */
function edges(path: Path, half: number): [Path, Path] {
  const left: Path = [];
  const right: Path = [];
  path.forEach((p, i) => {
    const a = path[Math.max(0, i - 1)] as Point;
    const b = path[Math.min(path.length - 1, i + 1)] as Point;
    const d = dist(a, b) || 1;
    const [nx, ny] = [(-(b.y - a.y) / d) * half, ((b.x - a.x) / d) * half];
    left.push({ x: p.x + nx, y: p.y + ny });
    right.push({ x: p.x - nx, y: p.y - ny });
  });
  return [left, right];
}

const ROWS = 28;
/** The outermost ink on each side of a letter, row by row down from just above the cap line. */
function sides(letter: Letter, half: number) {
  const left = new Array<number>(ROWS).fill(Number.POSITIVE_INFINITY);
  const right = new Array<number>(ROWS).fill(Number.NEGATIVE_INFINITY);
  for (const stroke of letter.strokes)
    for (const edge of [...edges(stroke, half), stroke])
      for (let i = 1; i < edge.length; i++)
        for (let k = 0; k <= 4; k++) {
          const p = between(edge[i - 1] as Point, edge[i] as Point, k / 4);
          const row = Math.round((p.y + 0.05) * (ROWS / 1.15));
          if (row < 0 || row >= ROWS) continue;
          left[row] = Math.min(left[row] as number, p.x);
          right[row] = Math.max(right[row] as number, p.x);
        }
  return { left, right };
}

export interface Word {
  letters: { letter: Letter; x: number }[];
  /** Dots at the end land one drawing at a time. */
  dots: { letter: Letter; x: number }[];
  /** Without the dots, which hang off the end. */
  width: number;
}

const SPACE = 0.4;

/** Spaces a word the way the hand does: by the room between letters, not their boxes. */
export function setWord(text: string, brush = 0.195, spacing = 0): Word {
  const upper = text.toUpperCase().normalize("NFD");
  const [, body = "", tail = ""] = /^([\s\S]*?)(\.*)$/u.exec(upper) ?? [];
  const chars = body.match(/\P{M}\p{M}*/gu) ?? [];
  if (chars.some((c) => c.trim() && !letterFor(c))) {
    const plain = text.normalize("NFC");
    // A guess, a little generous: it only has to fit the frame.
    const width = Array.from(plain).reduce(
      (w, c) => w + (c > "\u2e80" ? 1.35 : 0.95),
      0,
    );
    return {
      letters: [{ letter: { strokes: [], width, text: plain }, x: 0 }],
      dots: [],
      width,
    };
  }
  const placed: Word["letters"] = [];
  let before: ReturnType<typeof sides> | undefined;
  let x = 0;
  let skip = 0;
  const blanks = chars.filter((c) => !c.trim()).length;
  for (const char of [...chars, ...tail]) {
    const letter = letterFor(char);
    if (!letter) {
      skip += SPACE;
      continue;
    }
    const now = sides(letter, brush / 2);
    if (before) {
      const prev = before;
      const room = (shift: number) => {
        let sum = 0;
        let rows = 0;
        for (let r = 0; r < ROWS; r++) {
          const gap =
            shift + (now.left[r] as number) - (prev.right[r] as number);
          if (!Number.isFinite(gap)) continue;
          sum += Math.min(gap, ROOM_CAP);
          rows++;
        }
        return rows ? sum / rows : null;
      };
      let [lo, hi] = [0, 2];
      // A dot has only the letter's foot to go by, so it keeps clear of the whole letter.
      if (placed.length >= chars.length - blanks)
        lo = hi = Math.max(...prev.right) + DOT_ROOM - Math.min(...now.left);
      else if (room(0) === null) lo = hi = Math.max(...prev.right) + ROOM;
      for (let i = 0; i < 20; i++) {
        const middle = (lo + hi) / 2;
        if ((room(middle) as number) < ROOM) lo = middle;
        else hi = middle;
      }
      x += hi + spacing + skip;
    }
    placed.push({ letter, x });
    before = now;
    skip = 0;
  }
  const letters = placed.slice(0, placed.length - tail.length);
  const last = letters[letters.length - 1];
  return {
    letters,
    dots: placed.slice(letters.length),
    width: last ? last.x + last.letter.width : 0,
  };
}

/**
 * How far every point of a letter is from where the brush went down, along the
 * paint. Growing a letter shows the points nearer than some reach. A stroke that
 * hangs off another is entered at its own start, so a P gets its stem, then its
 * bowl from the top round.
 */
export function reachFrom(letter: Letter, root: [number, number]) {
  const { strokes } = letter;
  const near = (p: Point, path: Path) => {
    let best = { i: 0, d: Number.POSITIVE_INFINITY };
    path.forEach((q, i) => {
      const d = dist(p, q);
      if (d < best.d) best = { i, d };
    });
    return best;
  };
  const far = strokes.map((s) => s.map(() => Number.POSITIVE_INFINITY));
  const visit = (s: number, i: number, start: number, oneWay = 1) => {
    const row = far[s] as number[];
    const path = strokes[s] as Path;
    if (start >= (row[i] as number)) return;
    row[i] = start;
    for (const dir of [-1, 1])
      for (let k = i + dir; k >= 0 && k < path.length; k += dir) {
        const d =
          (row[k - dir] as number) +
          dist(path[k - dir] as Point, path[k] as Point) *
            (dir > 0 ? oneWay : 1);
        if (d >= (row[k] as number)) break;
        row[k] = d;
      }
    strokes.forEach((next, q) => {
      if (q === s) return;
      // Its start if that touches, else its end, else wherever the two meet.
      for (const k of [0, next.length - 1]) {
        const at = near(next[k] as Point, path);
        if (at.d >= JOINED) continue;
        visit(q, k, (row[at.i] as number) + at.d);
        return;
      }
      let meet = { k: 0, i: 0, d: JOINED };
      next.forEach((p, k) => {
        const at = near(p, path);
        if (at.d < meet.d) meet = { k, ...at };
      });
      if (meet.d < JOINED) visit(q, meet.k, (row[meet.i] as number) + meet.d);
    });
  };
  const inside = root[1] > 0 && root[1] < (strokes[root[0]]?.length ?? 0) - 1;
  // A loop is painted one way round: a C first, then the rest of the O.
  visit(root[0], root[1], 0, inside ? 2.6 : 1);
  // An accent or a dot touches nothing; it goes with whatever is left at the end.
  return far.map((row) => row.map((d) => (Number.isFinite(d) ? d : 1.2)));
}

/** The same for wiping, which takes a letter from its feet up. */
function wipeFrom(letter: Letter, root: [number, number]) {
  // From the letter itself, not from an accent over it.
  const top = Math.max(0, Math.min(...letter.strokes.flat().map((p) => p.y)));
  return reachFrom(letter, root).map((row, s) =>
    row.map((d, i) =>
      Math.max(((letter.strokes[s] as Path)[i] as Point).y - top, d * 0.3),
    ),
  );
}

/** The parts of each stroke within `reach`, cut exactly where the paint stops. */
export function cut(
  strokes: Path[],
  far: number[][],
  reachOf: (stroke: number) => number,
): Path[] {
  const out: Path[] = [];
  strokes.forEach((path, s) => {
    const reach = reachOf(s);
    const d = far[s] as number[];
    let run: Path = [];
    path.forEach((p, i) => {
      const [here, last] = [d[i] as number, d[i - 1] ?? 0];
      const inside = here <= reach;
      const was = i > 0 && last <= reach;
      if (i > 0 && inside !== was)
        run.push(
          between(
            path[i - 1] as Point,
            p,
            clamp((reach - last) / (here - last || 1)),
          ),
        );
      if (inside) run.push(p);
      else if (was) {
        out.push(run);
        run = [];
      }
    });
    if (run.length > 1) out.push(run);
  });
  return out.filter((r) => r.length > 1);
}

/** A stroke's end to start or finish at, picked by the hand: low ones to grow from, high to wipe to. */
function rootOf(letter: Letter, low: boolean, pick: number): [number, number] {
  const ends = letter.strokes.flatMap((s, i) =>
    [0, s.length - 1].map((k) => [i, k, (s[k] as Point).y] as const),
  );
  const good = ends.filter(([, , y]) => (low ? y > 0.6 : y < 0.4));
  const from = good[Math.floor(pick * good.length)];
  if (from) return [from[0], from[1]];
  // A loop, or a mark in the middle: the lowest or highest point it has.
  let best: [number, number, number] = [0, 0, Number.NEGATIVE_INFINITY];
  letter.strokes.forEach((s, i) => {
    s.forEach((p, k) => {
      const score = low ? p.y : -p.y;
      if (score > best[2]) best = [i, k, score];
    });
  });
  return [best[0], best[1]];
}

/** Bends a path part of the way onto another letter's strokes. */
function lean(path: Path, onto: Path[], dx: number, by: number): Path {
  const target = onto.flat();
  if (!target.length) return path;
  let push = path.map((p) => {
    let best = target[0] as Point;
    let d = Number.POSITIVE_INFINITY;
    for (const q of target) {
      const e = Math.hypot(q.x + dx - p.x, q.y - p.y);
      if (e < d) [best, d] = [q, e];
    }
    return { x: (best.x + dx - p.x) * by, y: (best.y - p.y) * by };
  });
  // Neighbours can head for different strokes. Evened out, the path stays one gesture.
  for (let pass = 0; pass < 4; pass++)
    push = push.map((_, i) => {
      let [x, y, n] = [0, 0, 0];
      for (
        let k = Math.max(0, i - 2);
        k <= Math.min(push.length - 1, i + 2);
        k++
      ) {
        x += (push[k] as Point).x;
        y += (push[k] as Point).y;
        n++;
      }
      return { x: x / n, y: y / n };
    });
  return path.map((p, i) => ({
    x: p.x + (push[i] as Point).x,
    y: p.y + (push[i] as Point).y,
  }));
}

/** What one drawing shows: words, by index, each whole or cut to a reach. */
export interface Cel {
  word: number;
  /** Painted from the bottom up to this reach. */
  grow?: number;
  /** Wiped from the bottom until this reach is left. */
  wipe?: number;
  dots?: number;
  /** Turning into, or out of, this word. */
  other?: number;
  /** How far through that turn, 0 to 1. */
  turn?: number;
}

/** "2,2,1" or [2, 2, 1] or 2: one count per word, and the last one repeats. */
const counts = (list: number | string | readonly number[], i: number) => {
  const all =
    typeof list === "string"
      ? list.split(",").map(Number)
      : typeof list === "number"
        ? [list]
        : list;
  const n = all[Math.min(i, all.length - 1)];
  return Math.max(0, Math.round(Number.isFinite(n) ? (n as number) : 1));
};

type Timing = Pick<BrushLetteringProps, "hold" | "tweens" | "rest" | "tail">;

/** The exposure sheet: one entry per drawing. `dots` is how many each word ends with. */
export function exposure(
  dots: readonly number[],
  answers: number,
  { hold = "2,2,1", tweens = 2, rest = 8, tail = 14 }: Timing = {},
): Cel[][] {
  const sheet: Cel[][] = [];
  const last = dots.length - 1;
  if (last >= 0) for (const grow of GROW) sheet.push([{ word: 0, grow }]);
  dots.forEach((n, word) => {
    const stay =
      word < last ? Math.max(1, counts(hold, word)) : Math.max(rest, n + 1);
    for (let i = 0; i < stay; i++) sheet.push([{ word, dots: Math.min(i, n) }]);
    if (word === last) return;
    const steps = counts(tweens, word);
    for (let i = 1; i <= steps; i++) {
      const turn = i / (steps + 1);
      sheet.push([
        { word, other: word + 1, turn, wipe: 0.75 * (1 - turn) },
        { word: word + 1, other: word, turn: 1 - turn, grow: 1.65 * turn },
      ]);
    }
  });
  if (answers > 0) {
    const n = dots[last] ?? 0;
    if (last >= 0) {
      LEAVE.forEach((wipe, i) => {
        sheet.push([{ word: last, wipe, dots: Math.max(0, n - 1 - i) }]);
      });
      for (let i = 0; i < BLANK; i++) sheet.push([]);
    }
    const end = ANSWER_LAG * (answers - 1) + ANSWER[0].length + tail;
    for (let i = 0; i < end; i++)
      sheet.push(
        Array.from({ length: answers }, (_, a): Cel[] => {
          const steps = ANSWER[a] ?? ANSWER[0];
          const at = i - a * ANSWER_LAG;
          if (at < 0) return [];
          return [{ word: last + 1 + a, grow: steps[at], dots: 9 }];
        }).flat(),
      );
  }
  return sheet;
}

/** A stroke ready to paint, in px. */
interface Painted {
  path: Path;
  seed: number;
  /** Narrower than the brush for the last specks. */
  brush?: number;
  text?: { copy: string; size: number };
}

/** Lines two words up so each letter turns into the one nearest it. Letters left over have no pair. */
export function pairUp(a: Word, b: Word) {
  const mid = (w: Word, i: number) => {
    const l = w.letters[i];
    return l ? l.x + l.letter.width / 2 - w.width / 2 : 0;
  };
  const [n, m] = [a.letters.length, b.letters.length];
  const shared = Math.min(n, m);
  let best = { shift: 0, cost: Number.POSITIVE_INFINITY };
  for (let shift = 0; shift <= Math.abs(n - m); shift++) {
    let cost = 0;
    for (let i = 0; i < shared; i++)
      cost += Math.abs(
        mid(a, n > m ? i + shift : i) - mid(b, n > m ? i : i + shift),
      );
    if (cost < best.cost - 1e-9) best = { shift, cost };
  }
  /** For letter `i` of `a`, its partner in `b`. */
  return (i: number) => {
    const k = n > m ? i - best.shift : i + best.shift;
    return k >= 0 && k < m && i < n ? k : -1;
  };
}

export interface BrushLetteringProps {
  /** Painted one after another. Split on spaces; pass an array to keep a phrase together. */
  words?: string | readonly string[];
  /** Two small words that answer the last one. Without it the last word stays standing. */
  answer?: string;
  /** Ink. Defaults to the theme foreground. */
  color?: string;
  /** Defaults to a brick red, brighter on a dark theme. */
  answerColor?: string;
  /** A flat colour, a CSS gradient, an image or "transparent". Defaults to the theme background. */
  background?: string;
  /** Cap height, px on a 1280 stage. Long words shrink to fit. */
  size?: number;
  answerSize?: number;
  /** Width of the brush, in cap heights. */
  brush?: number;
  /** Extra room between letters, in cap heights. */
  spacing?: number;
  /** How far apart the two answers sit: 1 is out by the edges, 0 is side by side. */
  spread?: number;
  /** Drawings a second. */
  rate?: number;
  /** Drawings each finished word stays: one number, or one per word ("2,2,1"). The last repeats. */
  hold?: number | string | readonly number[];
  /** Drawings between one word and the next, the same way. */
  tweens?: number | string | readonly number[];
  /** Drawings the last word stays, its dots included. */
  rest?: number;
  /** Drawings the finished answer stays. */
  tail?: number;
  /** How much each drawing differs from the last. 0 holds the same drawing still. */
  boil?: number;
  /** How unevenly the letters sit and size up against each other. */
  bounce?: number;
  /** Dry patches and flecks in the ink. 0 is wet and solid. */
  dryness?: number;
  /** Another take of the same words. */
  seed?: number;
  /** Playback rate: 2 plays the whole scene in half the frames. */
  speed?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

const DEFAULT_WORDS = "THEY SAY CODE CAN'T DANCE...";

const splitWords = (words: string | readonly string[]) =>
  (typeof words === "string" ? words.split(/\s+/) : words).filter((w) =>
    w.trim(),
  );
/** "WATCH THIS." to two words. Longer answers break in the middle. */
const splitAnswer = (answer: string) => {
  const all = answer.split(/\s+/).filter(Boolean);
  const half = Math.ceil(all.length / 2);
  return [all.slice(0, half), all.slice(half)]
    .map((w) => w.join(" "))
    .filter(Boolean);
};

/** Frames the whole piece takes. Set the composition's `durationInFrames` to it. */
export function brushLetteringFrames(
  props: BrushLetteringProps = {},
  fps: number = 30,
) {
  const { words = DEFAULT_WORDS, answer = "", rate = 12, speed = 1 } = props;
  const dots = splitWords(words).map((w) => setWord(w).dots.length);
  const drawings = exposure(dots, splitAnswer(answer).length, props).length;
  return Math.max(1, Math.ceil((drawings * fps) / rate / speed));
}

interface Grain {
  /** Height in px. The tile is `WIDE` times as wide, so a word does not repeat itself. */
  size: number;
  fine: Float32Array;
  broad: Float32Array;
}
const WIDE = 3;
/** How tall a tile is, in cap heights. */
const TILE = 1.3;
const grains = new Map<number, Grain>();
/** Two tiles of noise, 0 to 1, every value as likely as any other: flecks and patches. Made once per size. */
function grain(cap: number): Grain {
  // Half-octave steps, so words that shrink to fit share a tile.
  const size = Math.round(
    2 ** (clamp(Math.round(Math.log2(cap * TILE) * 2), 12, 20) / 2),
  );
  const made = grains.get(size);
  if (made) return made;
  const width = size * WIDE;
  const layer = (
    waves: readonly (readonly [number, number])[],
    key: number,
  ) => {
    const sum = new Float32Array(width * size);
    for (const [wave, weight] of waves) {
      const down = Math.max(2, Math.round(TILE / wave));
      const across = down * WIDE;
      const lattice = Float32Array.from({ length: across * down }, (_, i) =>
        rand(i, down, key),
      );
      // Where each column falls between two lattice points, once per wave.
      const near = new Uint16Array(width);
      const mix = new Float32Array(width);
      for (let x = 0; x < width; x++) {
        const f = (x / size) * down;
        near[x] = Math.floor(f);
        const t = f - Math.floor(f);
        mix[x] = t * t * (3 - 2 * t);
      }
      for (let y = 0; y < size; y++) {
        const f = (y / size) * down;
        const y0 = Math.floor(f);
        const ty = (f - y0) ** 2 * (3 - 2 * (f - y0));
        const [r0, r1] = [y0 * across, ((y0 + 1) % down) * across];
        for (let x = 0; x < width; x++) {
          const x0 = near[x] as number;
          const x1 = x0 + 1 === across ? 0 : x0 + 1;
          const tx = mix[x] as number;
          const [a, b] = [lattice[r0 + x0], lattice[r0 + x1]] as number[] as [
            number,
            number,
          ];
          const [c, d] = [lattice[r1 + x0], lattice[r1 + x1]] as number[] as [
            number,
            number,
          ];
          const top = a + (b - a) * tx;
          const v = top + (c + (d - c) * tx - top) * ty;
          sum[y * width + x] = (sum[y * width + x] as number) + v * weight;
        }
      }
    }
    // Rank every value, so a threshold of 0.1 always takes a tenth of the pixels.
    const scale = 4095 / waves.reduce((t, [, w]) => t + w, 0);
    const rank = new Float32Array(4096);
    for (const v of sum) {
      const bin = Math.floor(v * scale);
      rank[bin] = (rank[bin] as number) + 1 / sum.length;
    }
    for (let i = 1; i < rank.length; i++)
      rank[i] = (rank[i] as number) + (rank[i - 1] as number);
    return sum.map((v) => rank[Math.floor(v * scale)] as number);
  };
  const tile = {
    size,
    fine: layer(
      [
        [0.075, 0.5],
        [0.036, 1],
        [0.018, 0.9],
        [0.01, 0.5],
        [0.005, 0.25],
      ],
      11,
    ),
    broad: layer(
      [
        [0.5, 1],
        [0.22, 0.8],
        [0.1, 0.4],
      ],
      12,
    ),
  };
  grains.set(size, tile);
  return tile;
}

/** The outline of one stroke: rough along its sides, torn at its ends, corners a little worn. */
function outline(path: Path, cap: number, brush: number, seed: number) {
  const half = (brush / 2 - 0.004) * cap;
  const [left, right] = edges(path, 1);
  let length = 0;
  const along = path.map((p, i) => {
    if (i) length += dist(path[i - 1] as Point, p) / cap;
    return length;
  });
  const side = (edge: Path, key: number) =>
    edge.map((e, i) => {
      const p = path[i] as Point;
      const s = along[i] as number;
      const w =
        half +
        cap *
          (0.008 * ripple(s * 4, seed, key) +
            0.004 * ripple(s * 13, seed, key + 1) +
            0.002 * ripple(s * 33, seed, key + 2));
      return { x: p.x + (e.x - p.x) * w, y: p.y + (e.y - p.y) * w };
    });
  const [a, b] = [side(left, 1), side(right, 5)];
  // A dab is the brush pressed and lifted, so its corners are rounder.
  const worn = length < 0.25 ? 0.045 : 0.022;
  const end = (
    from: Point,
    to: Point,
    tip: Point,
    back: Point,
    key: number,
  ) => {
    const d = dist(tip, back) || 1;
    const [ux, uy] = [(tip.x - back.x) / d, (tip.y - back.y) / d];
    return Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const out =
        cap *
        (0.012 * ripple(t * 3, seed, key) +
          0.006 * ripple(t * 11, seed, key + 1) -
          worn * (2 * t - 1) ** 4);
      const p = between(from, to, t);
      return { x: p.x + ux * out, y: p.y + uy * out };
    });
  };
  const n = path.length - 1;
  // The sides stop short of the worn corners, or each leaves a hair sticking out.
  const trim = n > 7 ? 2 : 1;
  return [
    ...a.slice(trim, -trim),
    ...end(
      a[n] as Point,
      b[n] as Point,
      path[n] as Point,
      path[n - 1] as Point,
      20,
    ),
    ...b.slice(trim, -trim).reverse(),
    ...end(
      b[0] as Point,
      a[0] as Point,
      path[0] as Point,
      path[1] as Point,
      30,
    ),
  ];
}

let board: HTMLCanvasElement | undefined;

/** Paints strokes in one ink. The board carries how dry and how thin the ink is; the grain decides the rest. */
function paint(
  ctx: CanvasRenderingContext2D,
  strokes: Painted[],
  cap: number,
  brush: number,
  colour: string,
  dryness: number,
  seed: number,
) {
  if (!strokes.length) return;
  const { width, height } = ctx.canvas;
  const xs = strokes.flatMap((s) => s.path.map((p) => p.x));
  const ys = strokes.flatMap((s) => s.path.map((p) => p.y));
  const pad = cap * (brush + 0.15);
  const x0 = Math.floor(clamp(Math.min(...xs) - pad, 0, width));
  const y0 = Math.floor(clamp(Math.min(...ys) - pad, 0, height));
  const w = Math.ceil(clamp(Math.max(...xs) + pad, 0, width)) - x0;
  const h = Math.ceil(clamp(Math.max(...ys) + pad, 0, height)) - y0;
  if (w <= 0 || h <= 0) return;
  board ??= document.createElement("canvas");
  board.width = w;
  board.height = h;
  const b = board.getContext("2d", { willReadFrequently: true });
  if (!b) return;
  b.setTransform(1, 0, 0, 1, -x0, -y0);
  // Red says how dry the ink is and green how thin. Multiplied, two strokes
  // that cross come out wetter and darker than either.
  b.globalCompositeOperation = "multiply";
  for (const { path, seed: key, text, brush: press = brush } of strokes) {
    const [a, z] = [path[0] as Point, path[path.length - 1] as Point];
    const loop = dist(a, z) < cap * 0.3 && path.length > 12;
    const to = loop ? (path[path.length >> 1] as Point) : z;
    const wash = b.createLinearGradient(a.x, a.y, to.x, to.y);
    const long = Math.max(dist(a, to) / cap, 0.01);
    const thin = rand(key, 40) ** 1.6;
    const patch = rand(key, 41) < 0.2 ? 0.5 + 0.38 * rand(key, 42) : 0;
    const where = rand(key, 43);
    // Some ends lift off the paper instead of stopping. The wash runs straight
    // from end to end, so this is only for strokes that do too.
    let run = 0;
    for (let i = 1; i < path.length; i++)
      run += dist(path[i - 1] as Point, path[i] as Point) / cap;
    const lift = [44, 45].map((k) =>
      long > 0.35 && run < long * 1.08 && rand(key, k) < 0.3
        ? 0.05 + 0.13 * rand(key, k, 1)
        : 0,
    ) as [number, number];
    const stops = 2 + Math.ceil(long * 10);
    for (let i = 0; i <= stops; i++) {
      const t = i / stops;
      const near = clamp(1.2 - (Math.abs(t - where) * long) / 0.22);
      const up = Math.max(
        lift[0] && clamp(1 - (t * long) / lift[0]),
        lift[1] && clamp(1 - ((1 - t) * long) / lift[1]),
      );
      const dry = clamp((0.1 + patch * near + 0.45 * up) * dryness);
      const pale = clamp(
        (0.75 * thin + 0.34 * ripple(t * long * 4.5, key, 47) + 0.3 * up) *
          dryness,
      );
      const [red, green] = [dry, pale].map((v) => Math.round(v * 255));
      const alpha = 1 - 0.9 * up * Math.min(dryness, 1);
      wash.addColorStop(t, `rgba(${red},${green},0,${alpha.toFixed(3)})`);
    }
    b.fillStyle = wash;
    // A thin skirt, dry and pale: ink creeping into the paper.
    b.shadowColor = "#fff";
    b.shadowBlur = cap * 0.016;
    if (text) {
      b.font = `900 ${text.size}px system-ui, sans-serif`;
      b.textAlign = "center";
      b.fillText(text.copy, (a.x + z.x) / 2, a.y);
      continue;
    }
    b.beginPath();
    outline(path, cap, press, key).forEach((p, i) => {
      if (i) b.lineTo(p.x, p.y);
      else b.moveTo(p.x, p.y);
    });
    b.closePath();
    b.fill();
  }
  const img = b.getImageData(0, 0, w, h);
  const px = img.data;
  const { size, fine, broad } = grain(cap);
  const [ox, oy] = [
    Math.floor(rand(seed, 1) * size * WIDE),
    Math.floor(rand(seed, 2) * size),
  ];
  const { r, g, b: blue } = parseColor(colour);
  const [cr, cg, cb] = [r, g, blue].map((v) => Math.round(v * 255)) as [
    number,
    number,
    number,
  ];
  for (let y = 0; y < h; y++) {
    const row = ((y + oy) % size) * size * WIDE;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const cover = (px[i + 3] as number) / 255;
      if (cover === 0) continue;
      const at = row + ((x + ox) % (size * WIDE));
      const n = fine[at] as number;
      const m = broad[at] as number;
      const dry = (px[i] as number) / 255;
      const pale = (px[i + 1] as number) / 255;
      // How much ink is down…
      let ink = 1 - 0.36 * clamp(pale + (m - 0.6) * 0.45 * dryness);
      ink -= (0.015 + 0.4 * dry * dry) * (1 - n) * dryness;
      // …less what the brush skipped: whole patches where it ran dry, and a few specks.
      const bare =
        clamp((dry * dry * 0.42 - n) * 7) +
        clamp((n - 0.99 + 0.008 * m) * 130) * 0.8 * m * Math.min(dryness, 1);
      ink *= 1 - 0.8 * clamp(bare);
      px[i] = cr;
      px[i + 1] = cg;
      px[i + 2] = cb;
      // Where the brush lifts, the paper's high spots take ink first.
      px[i + 3] = 255 * clamp(ink) * clamp((cover - n * 0.4) / 0.5);
    }
  }
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.shadowColor = "transparent";
  b.globalCompositeOperation = "source-over";
  b.putImageData(img, 0, 0);
  ctx.drawImage(board, x0, y0);
}

export const BrushLettering = ({
  words = DEFAULT_WORDS,
  answer = "",
  color,
  answerColor,
  background,
  size = 243,
  answerSize = 65,
  brush = 0.195,
  spacing = 0,
  spread = 1,
  rate = 12,
  hold = "2,2,1",
  tweens = 2,
  rest = 8,
  tail = 14,
  boil = 1,
  bounce = 1,
  dryness = 1,
  seed = 1,
  speed = 1,
  theme,
  mode,
}: BrushLetteringProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Lists arrive as new arrays every render; their text is what matters.
  const script = JSON.stringify([
    splitWords(words),
    splitAnswer(answer),
    hold,
    tweens,
  ]);
  const { set, sheet, asked } = useMemo(() => {
    const [main, reply, holds, turns] = JSON.parse(script) as [
      string[],
      string[],
      string,
      string,
    ];
    const all = [...main, ...reply].map((w) => setWord(w, brush, spacing));
    return {
      set: all,
      asked: main.length,
      sheet: exposure(
        all.slice(0, main.length).map((w) => w.dots.length),
        reply.length,
        { hold: holds, tweens: turns, rest, tail },
      ),
    };
  }, [script, brush, spacing, rest, tail]);

  // Nudged, so a drawing due exactly on a frame is not lost to rounding.
  const drawing = Math.floor((frame / fps) * rate * speed + 1e-6);
  const ink = color || t.foreground;
  const paper = parseColor(t.background);
  const red =
    answerColor || (paper.r + paper.g + paper.b < 1.5 ? "#e5372a" : "#a3150c");

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const u = Math.min(width / 1280, height / 720);
    const cels = sheet[Math.min(drawing, sheet.length - 1)] ?? [];
    const take = boil > 0 ? drawing : 0;

    const capOf = (i: number) => {
      const word = set[i];
      if (!word) return 0;
      const small = i >= asked;
      const tailEnd = word.dots[word.dots.length - 1];
      const reach = tailEnd
        ? 2 * (tailEnd.x + tailEnd.letter.width) - word.width
        : word.width;
      const room = small ? width * 0.42 : width * 0.96;
      return Math.min(
        (small ? answerSize : size) * u,
        room / Math.max(reach, 0.1),
      );
    };
    /** Where a word's middle goes. */
    const centreOf = (i: number) => {
      if (i < asked) return width / 2;
      const [a, b] = [asked, asked + 1].map(
        (k) => ((set[k]?.width ?? 0) * capOf(k)) / 2,
      ) as [number, number];
      if (!set[asked + 1]) return width / 2;
      const gap = capOf(asked) * SPACE;
      const side = i === asked ? -1 : 1;
      const close = side < 0 ? -(b + gap / 2) : a + gap / 2;
      const wide =
        side *
        width *
        (side < 0
          ? Math.min(0.372, 0.47 - a / width)
          : Math.min(0.329, 0.47 - b / width));
      return width / 2 + lerp(close, wide, clamp(spread));
    };

    const strokesOf = (cel: Cel): Painted[] => {
      const word = set[cel.word];
      if (!word) return [];
      const cap = capOf(cel.word);
      const left = centreOf(cel.word) - (word.width * cap) / 2;
      const small = cel.word >= asked;
      const top = height * (small ? 0.543 : 0.516) - cap / 2;
      const other = cel.other === undefined ? undefined : set[cel.other];
      const pair = other ? pairUp(word, other) : undefined;
      const out: Painted[] = [];
      const add = (
        { letter, x }: Word["letters"][number],
        index: number,
        isDot: boolean,
      ) => {
        const who = [seed, cel.word, index] as const;
        let paths = letter.strokes;
        let press = brush;
        const partner = pair && !isDot ? pair(index) : -1;
        const twin = partner >= 0 ? other?.letters[partner] : undefined;
        // A pair is one letter turning into another: the nearer one is drawn.
        if (twin && (cel.turn ?? 0) > 0.5) return;
        if (twin && cel.turn === 0.5 && cel.grow !== undefined) return;
        if (letter.text) {
          if ((cel.grow ?? cel.wipe ?? 9) < 0.5) return;
          out.push({
            path: [
              { x: left, y: top + cap },
              { x: left + word.width * cap, y: top },
            ],
            seed: Math.floor(rand(...who, take) * 1e9),
            text: { copy: letter.text, size: cap * 1.35 },
          });
          return;
        }
        // Two letters trading places both lose their feet; anything else grows or goes.
        const grow = twin ? undefined : cel.grow;
        const wipe = twin ? 1 - 0.95 * (cel.turn ?? 0) : cel.wipe;
        const reach = grow ?? wipe;
        if (reach !== undefined && !isDot) {
          const low = grow !== undefined;
          // The answer's letters start from either end.
          const from = low && !(small && rand(...who, 10) < 0.45);
          const root = rootOf(letter, from, rand(...who, 7));
          // Down to a dab, only what is left around the brush's last touch counts.
          const dab = reach <= DAB;
          const far = (low || dab ? reachFrom : wipeFrom)(letter, root);
          if (dab) press = Math.min(brush, reach);
          const loose = low || dab ? 0.1 : 0.16;
          paths = cut(
            paths,
            far,
            (s) =>
              reach * (1 + loose * bell(...who, take, 8, low || dab ? 0 : s)),
          ).filter((p) => dab || low || p.length * STEP > 0.28);
        }
        if (twin && other)
          paths = paths.map((p) =>
            lean(
              p,
              twin.letter.strokes,
              twin.x - other.width / 2 - (x - word.width / 2),
              LEAN * (cel.turn ?? 0),
            ),
          );
        // The letter's own size and seat, the same in every drawing of it…
        const tall = 1 + 0.045 * bounce * bell(...who, 1);
        // (A dot is as long as the brush is wide.)
        const wide =
          (1 + 0.02 * bounce * bell(...who, 2)) *
          (isDot ? Math.min(1, brush / 0.195) : 1);
        const seat = 0.022 * bounce * bell(...who, 3);
        // …and this drawing's own hand.
        const hand = [...who, take] as const;
        const turn = 0.022 * boil * bell(...hand, 4);
        const [sx, sy] = [
          0.018 * boil * bell(...hand, 5),
          0.018 * boil * bell(...hand, 6),
        ];
        const cx = letter.width / 2;
        paths.forEach((path, s) => {
          let run = 0;
          out.push({
            seed: Math.floor(rand(...hand, 50 + s) * 1e9),
            // Accents sit clear of the letter, and get the corner of the brush.
            brush: path.every((p) => p.y < -0.05 || p.y > 1.01)
              ? press * 0.6
              : press,
            path: path.map((p, i) => {
              if (i) run += dist(path[i - 1] as Point, p);
              const wob = 0.02 * boil;
              const px =
                (p.x - cx) * wide + wob * ripple(run * 2.2, ...hand, 60 + s);
              const py =
                (p.y - 0.5) * tall + wob * ripple(run * 2.2, ...hand, 80 + s);
              return {
                x: left + (x + cx + sx + px - py * turn) * cap,
                y: top + (0.5 + seat + sy + py + px * turn) * cap,
              };
            }),
          });
        });
      };
      word.letters.forEach((l, i) => {
        // The last specks go one by one.
        if (cel.wipe === LEAVE[LEAVE.length - 1] && rand(seed, i, 9) < 0.35)
          return;
        add(l, i, false);
      });
      if (!pair && cel.grow === undefined)
        word.dots.slice(0, cel.dots ?? 0).forEach((l, i) => {
          add(l, 100 + i, true);
        });
      return out;
    };

    for (const cel of cels) {
      const small = cel.word >= asked;
      paint(
        ctx,
        strokesOf(cel),
        capOf(cel.word),
        brush,
        small ? red : ink,
        // The small words are thicker paint.
        small ? dryness * 0.6 : dryness,
        Math.floor(rand(seed, cel.word, take) * 1e9),
      );
    }
  }, [
    drawing,
    sheet,
    set,
    asked,
    width,
    height,
    ink,
    red,
    size,
    answerSize,
    brush,
    spread,
    boil,
    bounce,
    dryness,
    seed,
  ]);

  return (
    <AbsoluteFill style={{ background: background || t.background }}>
      <canvas
        ref={canvas}
        width={width}
        height={height}
        role="img"
        aria-label={[...splitWords(words), answer].join(" ").trim()}
        style={{ position: "absolute", inset: 0, maxWidth: "none" }}
      />
    </AbsoluteFill>
  );
};

export default BrushLettering;
