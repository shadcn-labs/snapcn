/**
 * Prompt Close-up — fitted constants. World units are stage px of a 1280×720 frame
 * at zoom 1, with the composer's left edge at x 0 and its centre line at y 0. Every
 * number here was measured on the reference frames (see index.tsx).
 */

/** The composer's geometry, in world px. `layout` overrides any of it. */
export const LAYOUT = {
  /** Border-box height of the pill (it is fully round: radius = height / 2). */
  height: 300.9,
  /** Narrowest the pill gets; it grows past this to hold a long prompt. */
  minWidth: 1820.3,
  /** Hairline border width. */
  border: 1.4,
  /** Grey disc behind the plus: centre x and radius. */
  discX: 151.6,
  discR: 93.5,
  /** Edge softness of the disc (a Gaussian sigma, px). */
  discSoft: 1.2,
  /** Plus: arm length (cap to cap) and stroke. */
  plusLen: 81,
  plusStroke: 9,
  /** Where the prompt starts, and its baseline (below the centre line). */
  textX: 272.6,
  baseline: 34.9,
  fontSize: 97.5,
  /** Letter spacing, em. */
  tracking: -0.03,
  /** Caret: gap after the last glyph, width, top and bottom (y). */
  caretGap: 4,
  caretW: 6.6,
  caretTop: -51.6,
  caretBottom: 52.4,
  /** Microphone glyph: centre x measured from the pill's right end, and its size. */
  micFromRight: 361,
  micScale: 1,
  /** Send button: centre x measured from the pill's right end, and its radius. */
  sendFromRight: 151.6,
  sendR: 93.5,
  /** Arrow inside the send button: half-height, chevron half-width and drop, stroke. */
  arrowH: 33,
  arrowW: 27,
  arrowDrop: 27,
  arrowStroke: 9.5,
  /** Space kept between the end of the prompt and the pill's right end. */
  tail: 570,
  /** The pill's drop shadow: offset y, blur sigma and spread. */
  shadowY: 17.2,
  shadowSigma: 24.1,
  shadowSpread: 0,
};

export type Layout = typeof LAYOUT;

/** Reference paint, light mode. Dark mode derives from the theme instead. */
export const PAINT = {
  page: "#fbfbfb",
  pill: "#ffffff",
  border: "#d3d3d3",
  disc: "#f2f2f2",
  plus: "#575757",
  text: "#141414",
  placeholder: "#a1a1a1",
  mic: "#808080",
  send: "#1c1c1c",
  arrow: "#ffffff",
};

/** The pill's drop shadow opacity (its geometry lives in LAYOUT). */
export const SHADOW_ALPHA = 0.064;

// --- Timing (30fps frames) ----------------------------------------------------

/** First keystroke: frames 0–6 hold the empty composer on its placeholder. */
export const DELAY = 7;
/** Leading words that land whole, one per beat (autocomplete-fast), then chars. */
export const WORDS_AT_ONCE = 2;
/** Frames between those whole words. */
export const WORD_BEAT = 8.5;
/** Frames per typed character: 1.8 → 16.7 keys/s; keys land on ceil(k · 1.8). */
export const CHAR_BEAT = 1.8;
/** Frames the shot holds after the last key. */
export const END_HOLD = 17;
/** The caret blinks on this period (frames) once typing stops; on for half. */
export const BLINK = 30;

// --- Camera -------------------------------------------------------------------

/** Screen x (of 1280) where the pill's left end sits before the pan. */
export const START_LEFT = 111.9;
/** Screen x (of 1280) where the pill's right end comes to rest (before the pull-back). */
export const END_RIGHT = 1257;
/** Screen y (of 720) of the pill's centre line. */
export const CENTRE_Y = 359.57;
/** The small nudge as the second word lands: distance (px) and length (frames). */
export const NUDGE = { dist: 18.69, frames: 6 };
/** The glide to the send button: starts this many frames before the first char, ends this many after the last key. */
export const PAN = { lead: 1, tail: 11, bezier: [0.6, 0, 0.3, 1] as const };
/** Push-in over the opening (zoom from → 1) and pull-back over the close. */
export const PUSH = { from: 0.9939, frames: 8 };
export const PULL = { frames: 14, peak: 1.007, to: 0.9163 };
/** The caret is never let past this fraction of the frame width. */
export const CARET_LIMIT = 0.8;
