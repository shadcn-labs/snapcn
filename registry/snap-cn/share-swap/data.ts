/**
 * Every number here was measured off a 1280x720, 30fps screen film, one sample
 * per frame, in its own pixels ("ref px" — the composition's pixels at 720p).
 * Frame 0 is the shot's first frame (source frame 368). Curves are
 * `[x1, y1, x2, y2]` cubic-beziers fitted on the 30fps grid.
 */

export type Bezier = readonly [number, number, number, number];

/** A word's slide in: appears `from` ref px right of home at `at`, lands over `frames`. */
export interface Entry {
  at: number;
  frames: number;
  from: number;
}

/** The shot's length at 30fps. The film cuts away on the next frame. */
export const DURATION = 107;

// --- type ----------------------------------------------------------------------

/** Geist fitted to the reference's grotesk (SF Pro), per word, at 720p. */
export const TYPE = {
  size: 60.25,
  weight: 500,
  /** em */
  tracking: -0.02,
  /** Extra px between words on top of the face's own space, at 720p. */
  wordSpacing: 0,
  /** Top of the line box, ref px. */
  top: 330,
  /** Horizontal nudge of the whole line off the frame centre, ref px. */
  dx: 0,
};

/** Text ink in the light reference — black, not the theme's #141414. */
export const INK = "#000000";

/** The page: a cool top washing to a warm bottom (same page as chat-publish). */
export const PAGE = { top: "#f3f5f6", bottom: "#f6f1ee" };

// --- the words arrive ----------------------------------------------------------

/** Every slide uses one curve: a near-vertical start, a long settle. */
export const ENTER_EASE: Bezier = [0, 0.885, 0.257, 0.978];

/** The first line's words, in order (lead, then the first ending). */
export const ENTER_FIRST: readonly Entry[] = [
  { at: -0.08, frames: 32.69, from: 158.27 },
  { at: 4.96, frames: 34.35, from: 96.95 },
  { at: 9.99, frames: 29.59, from: 76.8 },
];
/** Frames between first-line words past the measured ones. */
export const FIRST_STAGGER = 5.03;

/** The second ending's new words, relative to the swap. */
export const ENTER_SECOND: readonly Entry[] = [
  { at: -0.28, frames: 21.83, from: 79.71 },
  { at: 3.93, frames: 30.44, from: 53.59 },
];
export const SECOND_STAGGER = 4.21;

/** The first ending is held this long after its last word lands, then swapped. */
export const HOLD_FIRST = 35.01;
/** The line glides to its new centre, starting this long before the swap. */
export const GLIDE = {
  lead: 9.28,
  frames: 20.59,
  ease: [0.753, 0.097, 0.245, 0.944] as Bezier,
};

// --- the icon opens --------------------------------------------------------------

/** From the second ending's last word to the words parting. */
export const HOLD_SECOND = 11.25;
/** The words part for the icon: right side on `right`, the lead side on `left` (starts earlier). */
export const PART = {
  left: { lead: 2.3, frames: 15.84, ease: [0.651, -0.115, 0.366, 1] as Bezier },
  right: {
    lead: 0,
    frames: 13.3,
    ease: [0.627, 0.115, 0.342, 0.962] as Bezier,
  },
};

/** The pill: a stadium, ref px at rest. */
export const PILL = {
  w: 109.3,
  h: 92.1,
  /** Each side of the pill, on top of the word space it replaces, ref px. */
  gap: 9.5,
};
/** It pops from nothing, `at` after the words start to part. */
export const POP = {
  at: 6.44,
  frames: 9.66,
  ease: [0, 0.98, 0, 0.928] as Bezier,
};

/** The press: `at` after the words start to part; down `depth`, held `hold` frames. */
export const PRESS = {
  at: 15.82,
  hold: 8,
  depth: 0.819,
  down: { lead: 1.36, frames: 8.78, ease: [0, 1.235, 0.869, 0.948] as Bezier },
  up: { lead: 0.98, frames: 6.64, ease: [0.433, 0.405, 0, 0.925] as Bezier },
  /** Fill ramps are straight sRGB, CSS-style: to grey over 3 frames from press+1, to black over 2 from release. */
  greyFrom: 1,
  greyFrames: 3,
  blackFrames: 2,
};

/** Fills in the light reference: foreground, pressed grey, then black. */
export const FILL = { rest: "#141414", pressed: "#5a5a5a", active: "#000000" };

// --- the glyph -------------------------------------------------------------------

/** Share glyph, 24-unit box drawn at `size` x pill height, stroked. */
export const GLYPH = {
  size: 0.4,
  stroke: 2.7,
  path: "M3.14 15.07V20.07a2 2 0 0 0 2 2h13.72a2 2 0 0 0 2-2V15.07M12 15.8V2.6M6.52 8.09L12 2.6l5.48 5.49",
};

// --- out -------------------------------------------------------------------------

/**
 * Exponential ease-ins toward the cut, relative to the press:
 * `v = (e^(rate (t - start)) - 1) / (e^(rate (end - start)) - 1)` reaches 1 at `end`.
 */
export const EXIT = {
  /** The whole line shrinks about the frame centre; `by` at frame `ref` after the press. */
  scale: { start: 4.27, rate: 0.1703, by: 0.0698, ref: 30 },
  /** The words close back over the icon. */
  close: { start: 19.97, end: 31.77, rate: 0.459 },
  /** The pill shrinks to nothing on its own. */
  shrink: { start: 20.46, end: 33.79, rate: 0.2986 },
};
