/**
 * Every number here was measured off a 1280x720, 30fps screen film, one sample
 * per frame, in its own pixels ("ref px" — the composition's pixels at 720p).
 * Frame 0 is the film's first frame of the shot (source frame 214). Curves are
 * `[x1, y1, x2, y2]` cubic-beziers fitted on the 30fps grid.
 */

export type Bezier = readonly [number, number, number, number];

/** A fitted ease: starts at `from` (frames), runs `frames`, covers `by` ref px. */
export interface Move {
  from: number;
  frames: number;
  by: number;
  ease: Bezier;
}

/** The scene's length at 30fps: the press, then the exit's 30 frames. */
export const DURATION = 73;

// --- layout, ref px ----------------------------------------------------------

export const LAYOUT = {
  /** Left edge of the conversation column once it has slid home. */
  colX: 96.06,
  /** The reply's bottom edge on frame 0; it grows upward from here, like a chat. */
  bubbleBottom: 595.2,
  /** Reply bottom to card top. */
  gap: 47.45,
  bubbleRadius: 50.4,
};
/**
 * Message type: Geist 400 (its ink matches the film's within 2%), tracked in to
 * the film's word positions (1.9px rms over both lines), on an 81.1px pitch.
 * Padding is from the bubble's edge to the line box.
 */
export const TYPE = {
  size: 59.5,
  weight: 400,
  tracking: -0.03,
  wordSpacing: -2.45,
  line: 81.1,
  padX: 50.56,
  padTop: 41.5,
  padBottom: 37.8,
};
/** The mark's centre, from the bubble's top-left corner; its box. */
export const MARK = { x: 76.43, y: -79.51, w: 72.6, h: 64 };
/** The card: a header row as tall as its button over a bordered preview frame. */
export const CARD = {
  /** The card's left edge sits this far inside the reply's. */
  x: 0.67,
  w: 1022.48,
  padX: 43.9,
  padTop: 43.3,
  radius: 44,
  /** Whole pixels: Chrome floors a 1.5px border to 1. */
  border: 2,
  row: 94.5,
  rowGap: 41.75,
  frame: 530.5,
  frameRadius: 22,
  frameBorder: 2,
};
/** The icon tile, its glyph and the title beside it. */
export const TILE = { size: 77.6, radius: 18, border: 2, icon: 50 };
export const TITLE = { size: 44.5, weight: 500, tracking: 0, gap: 27.5 };
/** The button: a pill as tall as the header row, its label centred. */
export const BUTTON = {
  padX: 40.5,
  /** The pill stops short of the preview frame's right edge. */
  right: 1.7,
  /** Geist sits high in the pill; nudge the label onto the film's baseline. */
  labelY: 1.1,
  label: 37.5,
  weight: 500,
  tracking: -0.02,
};

// --- motion ------------------------------------------------------------------

/** The conversation slides in from the right; the cut lands a tenth of a frame in. */
export const SLIDE: Move = {
  from: -0.11,
  frames: 22.08,
  by: 171.85,
  ease: [0, 0.769, 0.271, 1],
};
/** The mark trails it: further, a little longer, the same shape. */
export const MARK_SLIDE: Move = {
  from: -0.122,
  frames: 24.67,
  by: 311.14,
  ease: [0.0022, 0.8357, 0.2908, 1.0074],
};
/** And settles 5.5px up onto its perch above the reply. */
export const MARK_RISE: Move = {
  from: -0.0125,
  frames: 25.01,
  by: 5.51,
  ease: [0.466, 0.1967, 0.1012, 1.0759],
};

/** How far the conversation scrolls to bring the card up, ref px. */
export const SCROLL_BY = 446.72;
/** Frame the scroll's table starts on. */
export const SCROLL_FROM = 12;
/**
 * The scroll's progress, one sample per frame from `SCROLL_FROM`. Not a bezier:
 * it accelerates ~1.38x a frame into a sharp peak (80px/frame) and brakes
 * from there, which no single cubic fits better than 0.8px. Measured to 0.05px,
 * the braking tail is the fitted exponential (tau 4.8 frames).
 */
export const SCROLL = [
  0, 0.0007, 0.00298, 0.00723, 0.01379, 0.02319, 0.03647, 0.05446, 0.079,
  0.11287, 0.16071, 0.23086, 0.3405, 0.52063, 0.66827, 0.74887, 0.80305,
  0.84248, 0.87271, 0.89654, 0.91553, 0.93104, 0.94344, 0.95404, 0.96265,
  0.96965, 0.97533, 0.97995, 0.98371, 0.98676, 0.98924, 0.99126, 0.99289,
  0.99423, 0.99531, 0.99619, 0.9969, 0.99748, 0.99795, 0.99834, 0.99865, 0.9989,
  0.99911, 0.99927, 0.99941, 0.99952, 0.99961, 0.99968, 0.99974, 0.99979,
  0.99983, 0.99986, 0.99989, 0.99991, 0.99993, 0.99994, 1,
];

/** The card rises on its own, over the scroll: a long, soft ease-out. */
export const CARD_RISE: Move = {
  from: 21.45,
  frames: 83.33,
  by: 239.72,
  ease: [0, 1.2273, 0.1621, 0.9623],
};

/** The press: in, held, out. The fill flips 1.5 frames after each edge. */
export const PRESS = {
  at: 43,
  hold: 7,
  depth: 0.8807,
  in: { frames: 7.12, ease: [0.072, 0.768, 0.198, 1] as Bezier },
  out: { frames: 5.62, ease: [0.122, 0.719, 0, 0.926] as Bezier },
  flip: 1.5,
  /** How far the pressed fill moves toward the page, straight sRGB. */
  fade: 0.305,
};

/** The click sends the page on up and out: an ease-in that is still at speed on the cut. */
export const EXIT: Move = {
  from: 0.72,
  frames: 29.96,
  by: 430.23,
  ease: [0.9679, -0.0297, 0.8927, 0.1341],
};

// --- paint -------------------------------------------------------------------

/**
 * The soft drop shadow under the reply and the card, fitted to the film's
 * falloff on all four sides (0.34 levels rms): y 14, blur 24, black at 4.4%.
 */
export const SHADOW = { y: 14, blur: 24, alpha: 0.044 };

/** The page: cool grey at the top to a warm peach at the bottom (fitted, light). */
export const PAGE = { top: "#f3f5f6", bottom: "#f6f1ee" };
