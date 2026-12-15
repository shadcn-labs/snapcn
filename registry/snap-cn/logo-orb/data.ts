/**
 * Every number here was measured off a 1280x720 30fps film, in its own pixels
 * ("ref px") and on its own frame clock (frame 0 = the first frame of the shot).
 * Curves are the keyframes the film was animated with, recovered by fitting
 * every frame: plain cubic-beziers, and After-Effects-style segments (two keys
 * with a speed and an influence at each end) where a move passes through a key.
 */

export type Bezier = readonly [number, number, number, number];

/** An After Effects segment: keys at `from`/`to`, speeds (value per frame), influences 0..1. */
export interface AeSegment {
  from: number;
  to: number;
  a: number;
  b: number;
  va: number;
  vb: number;
  ia: number;
  ib: number;
}

/** The mark's diameter once settled, ref px. */
export const MARK_SIZE = 76.8;
/** How far past its settled size the mark pops: 71.12 / 38.40 radius. */
export const POP_SCALE = 1.852;
/** Frames the pop takes to reach full size; it grows on this curve from frame -0.30. */
export const GROW = {
  from: -0.302,
  frames: 12.21,
  ease: [0.0477, 0.8937, 0, 0.9497] as Bezier,
};
/** Then it shrinks to its settled size on an ease-in-out. */
export const SHRINK = {
  from: 14.21,
  frames: 18.18,
  ease: [0.7303, 0.027, 0.2589, 1.0188] as Bezier,
};

/** The mark pops this far right of the frame's centre, ref px (it is not centred). */
export const START_DX = 16.18;
/** The lockup's vertical centre (the mark's centre) sits this far above the frame's. */
export const CENTRE_DY = -1.86;

/** The slide: three keys (13, 33, 55), 0 = popped position, 1 = settled lockup. */
export const SLIDE: readonly AeSegment[] = [
  {
    from: 13.005,
    to: 33.005,
    a: 0,
    b: 0.44975,
    va: 0,
    vb: 0.17829,
    ia: 0.72163,
    ib: 0.11691,
  },
  {
    from: 33.005,
    to: 55.01,
    a: 0.44975,
    b: 1,
    va: 0.17829,
    vb: 0,
    ia: 0.09898,
    ib: 0.84044,
  },
];
/** The slide starts here; every later beat is timed from it. */
export const SLIDE_AT = 13;
export const SLIDE_FRAMES = 42;

/** The first word lands on the slide's middle key; each next word this many frames later. */
export const FIRST_WORD = 33;
export const WORD_DELAY = 4;

/**
 * The orb's highlight. A sphere carrying two identical capsule decals, drawn in
 * orthographic projection. Decal = centre on the sphere (its projected x, y as a
 * share of the radius), angle in its tangent plane, half segment length and cap
 * radius (radians of arc). The tangent basis is e1 = up x c, e2 = c x e1.
 */
export const EYES = [
  { x: 0.10272, y: -0.33691, angle: 1.02285 },
  { x: 0.57924, y: -0.56234, angle: 1.33799 },
] as const;
export const EYE_HALF = 0.1547;
export const EYE_RADIUS = 0.1305;

/** Spin axis, in the picture plane, leaning this far (rad) from vertical toward +x. */
export const SPIN_AXIS = 0.44332;
/** The spin: one full turn about that axis, keys at 19, 32, 69 (degrees). */
export const SPIN: readonly AeSegment[] = [
  {
    from: 18.935,
    to: 32.091,
    a: 0,
    b: 89.32,
    va: 0,
    vb: 37.75,
    ia: 1,
    ib: 0.03589,
  },
  {
    from: 32.091,
    to: 68.963,
    a: 89.32,
    b: 360,
    va: 37.75,
    vb: 0,
    ia: 0.17534,
    ib: 1,
  },
];
/** The pop twists the orb about the view axis (degrees), then the slide untwists it. */
export const TWIST: readonly AeSegment[] = [
  {
    from: 0.014,
    to: 17.012,
    a: 0,
    b: -18.981,
    va: 0,
    vb: 0,
    ia: 0.33191,
    ib: 1,
  },
  {
    from: 16.949,
    to: 32.016,
    a: -18.981,
    b: 0,
    va: 0,
    vb: 0,
    ia: 0.66036,
    ib: 0.7296,
  },
];
/** Where each two-key chain hands over. */
export const SPIN_FROM = 18.935;
export const SPIN_TO = 68.963;
export const TWIST_SPLIT = 16.949;

/** The wordmark. Fitted Geist against the film's SF Pro Text. */
export const TYPE = {
  size: 82,
  weight: 400,
  tracking: -0.02,
  gap: 20.5,
  baseline: 28,
};

/** The film's last moving key; the hold runs from here. */
export const LAST_KEY = 69;
export const HOLD = 52;

/** The page and the ink, light mode, as filmed. */
export const PAGE = "#ffffff";
export const INK = "#000000";

/** Frames of the reference timeline for a set of timing props. */
export interface Timing {
  delay: number;
  popFrames: number;
  slideAt: number;
  slideFrames: number;
  spinFrames: number;
  wordDelay: number;
  holdFrames: number;
  words: number;
}

export const DEFAULT_TIMING: Timing = {
  delay: 0,
  popFrames: 12,
  slideAt: SLIDE_AT,
  slideFrames: SLIDE_FRAMES,
  spinFrames: 50,
  wordDelay: WORD_DELAY,
  holdFrames: HOLD,
  words: 2,
};

/** When the last thing moves (before `speed`), so the scene can hold after it. */
export const lastMove = (t: Timing) => {
  const k = t.slideFrames / SLIDE_FRAMES;
  const spinEnd = t.slideAt + (SPIN_FROM - SLIDE_AT) * k + t.spinFrames;
  const slideEnd = t.slideAt + t.slideFrames;
  const lastWord =
    t.slideAt + (FIRST_WORD - SLIDE_AT) * k + (t.words - 1) * t.wordDelay;
  return t.delay + Math.max(spinEnd, slideEnd, lastWord, t.popFrames);
};

/** Scene length in frames: the last move, then the hold. 121 for the film. */
export const logoOrbDuration = (t: Partial<Timing> = {}, speed = 1) => {
  const tt = { ...DEFAULT_TIMING, ...t };
  return Math.max(1, Math.round((lastMove(tt) + tt.holdFrames) / speed));
};
