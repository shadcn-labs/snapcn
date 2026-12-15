/**
 * Every number here was measured off a 1280x720, 30fps screen recording of a
 * prompt-to-app film: two of its shots, an analytics dashboard (45 frames) and a
 * room planner (61 frames), cut hard together. Units are px on a 1280x720 stage
 * and frames at 30fps; the component multiplies them out to its own size.
 */

/** A CSS cubic-bezier, as `[x1, y1, x2, y2]`. */
export type Bez = readonly [number, number, number, number];

/** One eased leg of a move: it starts `at` frames in and runs `frames` long. */
export interface Leg {
  at: number;
  frames: number;
  /** How far it carries the field, px along each card's path. */
  distance: number;
  ease: Bez;
}

/** A scale that eases between 1 and `to` about the frame centre. */
export interface Zoom {
  to: number;
  at: number;
  frames: number;
  ease: Bez;
}

/**
 * How one shot moves. Every card rides its own path, but all of them travel it
 * at the same speed: the recording's cards stay exactly abreast, 38.9px a frame
 * each on the frame before the cut. So one progress curve, `L`, drives them all.
 */
export interface Motion {
  /** The burst every shot opens on: a hard decelerate out of the cut. */
  enter: Leg;
  /** Px per frame once the burst has spent itself. */
  drift: number;
  /** The whip into the next cut. `at` counts back from the shot's last frame. */
  exit?: Leg;
  /** The card layer lands from closer: scale `to` → 1 over the opening frames. */
  land?: Zoom;
  /** The backdrop falls away under the whip, counted back from the last frame. */
  recede?: { code: Zoom; labels: Zoom };
  /** The push into the next shot: everything scales 1 → `to`, counted back from the last frame. */
  push?: Zoom;
}

// <fit:motion>
/** The dashboard shot: a bowl. Cards sweep down the left, along the bottom and out top-right. */
export const BOWL: Motion = {
  enter: {
    at: 0.24,
    frames: 31.27,
    distance: 478.05,
    ease: [0, 0.5328, 0.3456, 1],
  },
  drift: 0.7412,
  exit: {
    at: 18.98,
    frames: 20.78,
    distance: 428,
    ease: [0.8406, 0, 1, 0.2495],
  },
  land: {
    to: 1.1194,
    at: 0,
    frames: 21.32,
    ease: [0.0145, 0.2055, 0.2505, 0.9376],
  },
  recede: {
    code: { to: 0.8598, at: 19.88, frames: 20.03, ease: [0.155, 0, 1, 0.0744] },
    labels: {
      to: 0.8777,
      at: 13.28,
      frames: 22.19,
      ease: [1, 0, 0.3932, 0.9813],
    },
  },
};

/** The room shot: an arch. Cards rise up the left, over the top and down the right. */
export const ARCH: Motion = {
  enter: {
    at: -0.01,
    frames: 20.1,
    distance: 302.4,
    ease: [0.005, 0.149, 0, 1],
  },
  drift: 2.101,
  push: {
    to: 1.4472,
    at: 13.66,
    frames: 19.99,
    ease: [0.817, 0, 0.543, 0.1966],
  },
};
// </fit:motion>

/** The frame of each shot its paths are measured from: `L` is zero here. */
export const REST_FRAME = 25;

/**
 * A place in the stream. `seq` is its order along the stream (0 = furthest
 * downstream), which picks its card: `cards[seq % cards.length]`. Slots are
 * listed back to front. `x` and `y` are its top-left as polynomials in
 * `L / 500`; past `[lo, hi]`, where the recording stops showing it, it carries
 * on in a straight line.
 */
export interface Slot {
  seq: number;
  w: number;
  h: number;
  x: readonly number[];
  y: readonly number[];
  lo: number;
  hi: number;
}

// <fit:slots>
export const BOWL_SLOTS: readonly Slot[] = [
  {
    seq: 2,
    w: 408.27,
    h: 228.84,
    x: [1240.6, 485, 97.7, 993, 2520.8, 2323.2, 733.6],
    y: [60.2, 182, 631.6, 280.2, 653.6, 1235.9, 636.3],
    lo: -0.977,
    hi: -0.024,
  },
  {
    seq: 1,
    w: 260.05,
    h: 129.23,
    x: [1761.5, 1118.7, 385.8],
    y: [-197.6, -550.3, -156.4],
    lo: -0.977,
    hi: -0.632,
  },
  {
    seq: 0,
    w: 309.2,
    h: 200.6,
    x: [1921.3, 1118.7, 385.8],
    y: [-398.3, -550.3, -156.4],
    lo: -0.977,
    hi: -0.632,
  },
  {
    seq: 3,
    w: 190.17,
    h: 164.57,
    x: [1140.7, 462.7, 233.3, 596.1, 1193.7, 1245.2, 478.3],
    y: [89.9, -244.5, 534.4, 1833, 4291.5, 4938.7, 2067.5],
    lo: -0.977,
    hi: 0.112,
  },
  {
    seq: 4,
    w: 323.1,
    h: 249.55,
    x: [898.1, 352.7, 9.2, 178.1, 178.3, 28.9, -36.9],
    y: [168.4, -379.1, 61.1, 223.3, 213.2, 121.3, 22.3],
    lo: -0.977,
    hi: 0.363,
  },
  {
    seq: 5,
    w: 309.2,
    h: 200.6,
    x: [752.9, 388.1, -107.1, -23.6, 57.4, 112, 63.3],
    y: [348, -326.6, -126.7, -2.2, 160.4, 412.4, 220.3],
    lo: -0.977,
    hi: 0.363,
  },
  {
    seq: 6,
    w: 260.05,
    h: 129.23,
    x: [601.2, 468.6, -102.8, -129.9, 13.4, 133.1, 77.8],
    y: [507, -175.7, -255.7, -137.7, 134.8, 560.5, 348.7],
    lo: -0.977,
    hi: 0.363,
  },
  {
    seq: 7,
    w: 408.27,
    h: 228.84,
    x: [316.5, 495.6, 19.3, -49.4, -100.9, -134.1, -66.8],
    y: [503.9, 20.2, -248.1, -184.9, 76.4, 372.5, 219.4],
    lo: -0.977,
    hi: 0.363,
  },
  {
    seq: 8,
    w: 190.17,
    h: 164.57,
    x: [210.9, 455.7, 74.4, 305.7, 923.1, 1212.6, 581.2],
    y: [506.9, 167, -134.1, -349.3, -1035.3, -1364.9, -628.8],
    lo: -0.747,
    hi: 0.158,
  },
  {
    seq: 9,
    w: 323.1,
    h: 249.55,
    x: [-55.9, 410.7, 96.8, 146.7, -265, -407.3, 395.2],
    y: [382.6, 239, -79.8, -156.9, -104.7, 525.1, 731.8],
    lo: -0.485,
    hi: 0.363,
  },
  {
    seq: 10,
    w: 309.2,
    h: 200.6,
    x: [-235, 364.6, 166.8, 286.5, -1034.8],
    y: [295.7, 274.2, 9.7, -129.8, 62.8],
    lo: -0.121,
    hi: 0.363,
  },
  {
    seq: 11,
    w: 260.05,
    h: 129.23,
    x: [-394.5, 364.6, 166.8, 286.5, -1034.8],
    y: [213, 274.2, 9.7, -129.8, 62.8],
    lo: -0.121,
    hi: 0.363,
  },
];
export const ARCH_SLOTS: readonly Slot[] = [
  {
    seq: 0,
    w: 202.3,
    h: 151.7,
    x: [1433.11, 834.87, 788.7, 495.22],
    y: [344.72, 132.09, -96.81],
    lo: -0.7,
    hi: -0.289,
  },
  {
    seq: 1,
    w: 251.4,
    h: 275.3,
    x: [1221.9, 468.26, 79.6, 74.28, 53.15, 10.22],
    y: [237.16, 179.09, -174.16, -192.76, -261.6, -208.12],
    lo: -0.7,
    hi: 0.063,
  },
  {
    seq: 2,
    w: 323.5,
    h: 245,
    x: [1010.7, 427.8, 9.96, 146.59, 329.21, 207.54],
    y: [161.99, 236.84, -234.71, -544.54, -460.63, -165.65],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 3,
    w: 286,
    h: 189.2,
    x: [863.33, 426.55, -38.51, 81.93, 53.57, -34.73],
    y: [83.92, 263.72, 65.24, -113.31, 14.19, -24.64],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 4,
    w: 202.3,
    h: 151.7,
    x: [728.39, 480.26, -56.38, -87.18, -144.08, -185.97],
    y: [16.23, 152.61, 248.1, -153.82, -141.47, -4.91],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 5,
    w: 238.86,
    h: 249.1,
    x: [561.24, 495.9, 60.93, -147.15, -292.31, -213.73],
    y: [-48.1, -78.68, 306.21, 14.36, -221.08, -119.34],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 6,
    w: 91.15,
    h: 146.7,
    x: [470.04, 495.6, 90.69, 167.86, 657.72, 588.5],
    y: [-90.12, -272.72, 160.85, -4.53, -534.72, -386.9],
    lo: -0.7,
    hi: 0.109,
  },
  {
    seq: 7,
    w: 197.9,
    h: 215,
    x: [354.66, 421.64, 112.51, 39.76, -100.21, -68.7],
    y: [41.83, -273.15, 161.94, 175.87, 158.56, 135.4],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 8,
    w: 260.6,
    h: 175.4,
    x: [170.74, 366.65, 29.92, 102.78, -291.15, -318.57],
    y: [186.1, -341.55, 18, 123.97, -2.97, 228.18],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 10,
    w: 238.86,
    h: 249.1,
    x: [-58.44, 453.93, 631.86, -2257.2, -2588.43, 2482.65],
    y: [315.92, -1.41, -374.67, 40.44, 675.96, -706.42],
    lo: -0.7,
    hi: 0.147,
  },
  {
    seq: 9,
    w: 251.4,
    h: 275.3,
    x: [25.56, 424.14, -201.44, 198.03, 1486.82, 1557.85],
    y: [263.86, -273, -350.11, 833.04, 1469.54, 122.88],
    lo: -0.484,
    hi: 0.147,
  },
];
// </fit:slots>

/** The recording's backdrop: a cool-to-warm wash, top to bottom (8-bit steps are the codec's). */
export const PAPER = [
  "rgb(242.9, 245.1, 245.8)",
  "rgb(243.4, 243.8, 243.8)",
  "rgb(244.1, 242.8, 241.9)",
  "rgb(244.9, 241.9, 239.8)",
  "rgb(246, 241.2, 237.7)",
] as const;

/** The composer, measured at rest: 596px wide, 66 tall, centred. */
export const PILL = {
  /** Resting width; the first shot opens at `from` and narrows over `frames`. */
  width: 595.6,
  from: 743.6,
  frames: 16.21,
  ease: [0.0253, 1.0451, 0.7812, 0.9705] as Bez,
  height: 66,
  /** Centre offset from the frame centre. */
  x: -0.7,
  fill: "#fcfcfc",
  ink: "#0a0a0a",
  /** Lifted, not floated: a 1px contact shade and a soft fall below (15 levels deep at 2px, gone by 25px). */
  shadow: "0 0 0 1px rgba(0, 0, 0, 0.06), 0 7px 18px rgba(0, 0, 0, 0.09)",
  /** The plus button: a 40px ring, centred 33.8px in. */
  plus: 40,
  plusX: 33.8,
  ring: "#e4e4e4",
  /** Prompt type: Geist 400 at 24.8px, cap top 24px down. */
  textX: 68.8,
  textSize: 24.8,
  capTop: 24,
  /** The mic's centre, from the right end. */
  micRight: 85.4,
  /** The send disc: 41px, 12.4px in from the right end. */
  send: 41,
  sendRight: 12.4,
  sendFill: "#0a0a0a",
} as const;

/** Typing: the first character after `typed` lands 2.4 frames in, then one every 1.5. */
export const TYPE_AT = 2.4;
export const TYPE_EVERY = 1.5;

/** Counters run from the cut over this curve. */
export const COUNT = { at: 0, frames: 30, ease: [0.2, 0.6, 0.35, 1] as Bez };

/**
 * Histogram: 28 bins on a 10.2px pitch from x 18.3, 8.5 wide, standing on y 216.
 * The bell is a Student-t (peak px, scale in bins, nu), fitted to 0.7px rms.
 */
export const HIST = {
  bins: 28,
  x: 18.3,
  pitch: 10.2,
  width: 8.5,
  base: 216,
  miss: "#afd4fa",
  hit: "#0881fb",
  bell: [115.89, 5.099, 4.121],
  /** One peak: bars rise in a wave from the left, bar i `stagger * i` frames after `at`. */
  grow: {
    at: 0.548,
    stagger: 1.077,
    frames: 13.07,
    ease: [0.201, 0.585, 0.287, 0.988] as Bez,
  },
  /** Two peaks: the bell walks from one to the other, the same wave but slower. */
  shift: {
    at: -7.645,
    stagger: 0.407,
    frames: 39.02,
    ease: [0.941, -0.329, 0.54, 0.776] as Bez,
  },
} as const;

/** Labels slide in and settle: 0.73 of the way left to go each frame. */
export const LABEL_IN = {
  frames: 22.18,
  ease: [0.003, 0.97, 0.253, 0.999] as Bez,
};

/** Where labels go when a shot does not place them: `[dot left, middle]`. */
export const LABEL_SPOTS = {
  bowl: [
    [1007, 50],
    [324, 120.5],
    [278.3, 265],
    [1137.4, 559],
    [835, 208],
  ],
  arch: [
    [683, 568],
    [331, 481],
    [960, 640],
  ],
} as const satisfies Record<
  "bowl" | "arch",
  readonly (readonly [number, number])[]
>;

/** The faint code behind each flow: Geist Mono, its top-left, and the point it recedes about. */
export const CODE_BOX = {
  bowl: { x: 200, y: 12, size: 15.6, line: 28.7, pivot: [491, 223] },
  arch: { x: 78, y: 473, size: 18.7, line: 28.5, pivot: [640, 360] },
} as const;

/** Card numerals: Geist at `size`, `x` in from the card's left, cap top `above` the card or `below` it. */
export const NUMERAL = {
  bowl: { size: 15.5, x: 6.5, above: -16.5, below: 5.5 },
  arch: { size: 18.7, x: 5.5, above: -19.3, below: 5.7 },
} as const;

/**
 * Each chart's paint, fitted off the recording: a base wash under soft blobs,
 * top layer first. Joined with commas it is a CSS `background`.
 */
export const SURFACE: Record<string, readonly string[]> = {
  progress: [
    "radial-gradient(42.2% 61.8% at 98.0% 119.4%, rgba(15, 7, 0, 0.662) 0%, rgba(15, 7, 0, 0.582) 25%, rgba(15, 7, 0, 0.372) 50%, rgba(15, 7, 0, 0.126) 75%, rgba(15, 7, 0, 0) 100%)",
    "radial-gradient(58.0% 31.7% at 76.8% 28.2%, rgba(65, 159, 255, 0.405) 0%, rgba(65, 159, 255, 0.356) 25%, rgba(65, 159, 255, 0.228) 50%, rgba(65, 159, 255, 0.077) 75%, rgba(65, 159, 255, 0) 100%)",
    "radial-gradient(78.1% 98.4% at 8.3% -14.7%, rgba(255, 241, 236, 0.885) 0%, rgba(255, 241, 236, 0.778) 25%, rgba(255, 241, 236, 0.498) 50%, rgba(255, 241, 236, 0.169) 75%, rgba(255, 241, 236, 0) 100%)",
    "radial-gradient(54.3% 47.9% at 104.4% 1.4%, rgba(0, 27, 59, 1) 0%, rgba(0, 27, 59, 0.879) 25%, rgba(0, 27, 59, 0.562) 50%, rgba(0, 27, 59, 0.191) 75%, rgba(0, 27, 59, 0) 100%)",
    "linear-gradient(246.3deg, #d0e0fb, #088aff)",
  ],
  bars: [
    "radial-gradient(80.7% 247.4% at 108.0% 53.4%, rgba(12, 22, 37, 0.997) 0%, rgba(12, 22, 37, 0.876) 25%, rgba(12, 22, 37, 0.561) 50%, rgba(12, 22, 37, 0.190) 75%, rgba(12, 22, 37, 0) 100%)",
    "radial-gradient(57.6% 47.4% at 45.2% 57.9%, rgba(0, 113, 206, 0.713) 0%, rgba(0, 113, 206, 0.627) 25%, rgba(0, 113, 206, 0.401) 50%, rgba(0, 113, 206, 0.136) 75%, rgba(0, 113, 206, 0) 100%)",
    "radial-gradient(43.8% 216.1% at 0.9% 28.0%, rgba(146, 194, 238, 0.999) 0%, rgba(146, 194, 238, 0.878) 25%, rgba(146, 194, 238, 0.562) 50%, rgba(146, 194, 238, 0.191) 75%, rgba(146, 194, 238, 0) 100%)",
    "linear-gradient(180.0deg, #5879fc, #1348dd)",
  ],
  lines: [
    "radial-gradient(53.1% 100.8% at 53.1% -11.4%, rgba(6, 95, 184, 0.925) 0%, rgba(6, 95, 184, 0.813) 25%, rgba(6, 95, 184, 0.520) 50%, rgba(6, 95, 184, 0.177) 75%, rgba(6, 95, 184, 0) 100%)",
    "radial-gradient(60.5% 170.7% at 112.2% 130.0%, rgba(238, 235, 232, 0.996) 0%, rgba(238, 235, 232, 0.876) 25%, rgba(238, 235, 232, 0.560) 50%, rgba(238, 235, 232, 0.190) 75%, rgba(238, 235, 232, 0) 100%)",
    "radial-gradient(141.0% 66.7% at 91.0% 109.2%, rgba(83, 70, 146, 1) 0%, rgba(83, 70, 146, 0.879) 25%, rgba(83, 70, 146, 0.562) 50%, rgba(83, 70, 146, 0.191) 75%, rgba(83, 70, 146, 0) 100%)",
    "radial-gradient(59.7% 72.1% at 40.9% 43.4%, rgba(38, 33, 79, 0.998) 0%, rgba(38, 33, 79, 0.877) 25%, rgba(38, 33, 79, 0.562) 50%, rgba(38, 33, 79, 0.191) 75%, rgba(38, 33, 79, 0) 100%)",
    "linear-gradient(180.0deg, #3370b2, #410253)",
  ],
  ticks: ["#0d64c2"],
  histogram: ["#313035"],
};

// --- Content ----------------------------------------------------------------

interface CardBase {
  /** A small numeral beside the card, e.g. "01". */
  numeral?: string;
  /** Above the card's top-left (default) or under its bottom-left. */
  numeralAt?: "above" | "below";
  /** Size on the 1280x720 stage. Defaults to the kind's own. */
  size?: [number, number];
}

export interface ImageCard extends CardBase {
  kind: "image";
  src: string;
  /** `object-position` for the crop. */
  focus?: string;
}

export interface MetricCard extends CardBase {
  kind: "metric";
  /** What it draws: a bell histogram, monthly bars, a segmented meter, a tick meter, forecast bands. */
  chart?: "histogram" | "bars" | "progress" | "ticks" | "lines";
  title?: string;
  /** Small mono caption above the value. */
  eyebrow?: string;
  subtitle?: string;
  /** Up to three legend entries, top-right. */
  legend?: string[];
  /** A number that counts: `[from, to]`, or one value to hold. */
  value?: number | [number, number];
  prefix?: string;
  suffix?: string;
  /** Round the count to this step: 10 shows $650K, $660K … */
  step?: number;
  /** Mono line under the chart. */
  footer?: string;
  /** Axis marks under a histogram, left to right. */
  axis?: string[];
  /** Histogram: the share of bins on the right drawn as hits. */
  split?: number;
  /** Histogram: the bin the bell peaks on (0-27); a pair walks it from one to the other. */
  peak?: number | [number, number];
  /** Draw the final state: no count, no growing bars. */
  still?: boolean;
  /** Any CSS background for the card. Defaults to the recording's paint for the chart. */
  surface?: string;
  /** Type colour on that surface. */
  ink?: string;
  /** The chart's highlight. Defaults to the shot's accent. */
  accent?: string;
}

export interface CaptionCard extends CardBase {
  kind: "caption";
  /** The band's line, e.g. "Measurements". */
  label: string;
  /** The band colour. Defaults to the shot's accent. */
  color?: string;
  /** The panel above the band. Defaults to a pale wash of `color`. */
  tint?: string;
  /** A drawing for the panel. Left out, a line sketch is drawn in code. */
  image?: string;
  /** Two dimension marks on the built-in sketch. */
  marks?: [string, string];
}

export interface CodeCard extends CardBase {
  kind: "code";
  code: string;
  /** Card colour. Defaults to a deep shade of the shot's accent. */
  color?: string;
  /** Type colour. */
  ink?: string;
}

export type MontageCard = ImageCard | MetricCard | CaptionCard | CodeCard;

export interface MontageLabel {
  text: string;
  /** A dot before the text: a colour, or `true` for the shot's accent. */
  dot?: string | boolean;
  /** Type size, px on the 1280x720 stage. */
  size?: number;
  /** Monospace (default) or the sans face. */
  mono?: boolean;
  color?: string;
  /** `[dot left, middle]` on the 1280x720 stage. Left out, the shot's next spot. */
  at?: [number, number];
  /** Frames into the shot it starts sliding in. */
  from?: number;
  /** How far it slides, px; negative slides in from the right. */
  slide?: number;
}

export interface MontageShot {
  /** What gets typed into the composer. */
  prompt: string;
  /** How many characters are already there when the shot opens. */
  typed?: number;
  /** Cards stream in this order; a short list repeats down the stream. */
  cards?: MontageCard[];
  labels?: MontageLabel[];
  /** The shot's colour: legends, dots, bands. */
  accent?: string;
  /** Faint code behind everything. */
  code?: string;
  codeColor?: string;
  /** Frames. */
  duration?: number;
  /** The path the cards stream along. Alternates bowl, arch by default. */
  flow?: "bowl" | "arch";
}

const STOCK = (n: number) =>
  `https://media.snapcn.dev/demos/showcase/stock-${n}.webp`;

const ARR_CODE = `const bpm = 112;
const pattern = [36, null, 36, 43, 39, null, 46, 43];
const stepMs = (60_000 / bpm) / 4;

let step = 0;

const sequence = onEveryBeat(() => {
  const note = pattern[step];

  if (note !== null) {
    playNote(note, 0.12);
  }
  step = (step + 1) % pattern.length;
}, stepMs);`;

const TRIP_CODE = `const sun = new THREE.DirectionalLight(
  0xfff4e5, 2.4
);
sun.position.set(-3.2, 5.8, 2.4);

const route = await trail.plan({
  from: "Lauterbrunnen",
  to: "Schilthorn",
});`;

export const DEFAULT_SHOTS: MontageShot[] = [
  {
    prompt: "Make an app for ARR tracking",
    typed: 19,
    accent: "#1d6bff",
    code: ARR_CODE,
    duration: 45,
    flow: "bowl",
    cards: [
      {
        kind: "metric",
        chart: "progress",
        eyebrow: "ARR AT RISK",
        value: [650, 890],
        prefix: "$",
        suffix: "K",
        step: 10,
        footer: "3 ACCOUNTS · NORTHWIND $420K",
        numeral: "05",
      },
      {
        kind: "metric",
        chart: "bars",
        title: "Monthly ARR",
        subtitle: "Booked monthly, from the first invoice to today.",
        legend: ["BOOKED", "FORECAST P50", "PLAN"],
        numeral: "01",
      },
      {
        kind: "metric",
        chart: "lines",
        title: "ARR forecast",
        subtitle:
          "4,000 simulated paths for the book. The bands hold 50% and 90% of outcomes.",
        legend: ["MEDIAN", "P5 TO P95", "Q4 27 LANDING"],
      },
      {
        kind: "metric",
        chart: "ticks",
        eyebrow: "PATHS HITTING PLAN",
        value: 1280,
        footer: "OF 4,000 · PLAN $22.52M",
      },
      {
        kind: "metric",
        chart: "histogram",
        title: "Ending ARR",
        subtitle: "Where the book lands in Q4 27.",
        legend: ["MISSES", "HITS PLAN"],
        axis: ["$19M", "$21M", "PLAN $22.5M", "$24M"],
      },
    ],
    labels: [
      { text: "HIGH", dot: "#8f56ff", size: 11.5 },
      { text: "Q4 27 LANDING", dot: true, size: 20.4, from: 9.27, slide: 29.3 },
      { text: "RAISES", dot: true, size: 10.5, from: 15.9, slide: 30.2 },
      { text: "PLAN $22.5M", mono: false, size: 14, from: 15.92, slide: -23.3 },
    ],
  },
  {
    prompt: "Plan a trip to the mountains",
    accent: "#02673b",
    code: TRIP_CODE,
    duration: 61,
    flow: "arch",
    cards: [
      { kind: "image", src: STOCK(1016) },
      {
        kind: "caption",
        label: "Elevation",
        marks: ["2,450 m", "12 km"],
        numeral: "03",
      },
      { kind: "image", src: STOCK(402) },
      { kind: "image", src: STOCK(564) },
      { kind: "code", code: `"focal": 35,\n"f": 5.6,\n"depth": true` },
      { kind: "image", src: STOCK(631) },
      { kind: "image", src: STOCK(716) },
      { kind: "image", src: STOCK(888) },
      { kind: "image", src: STOCK(906), numeral: "01" },
    ],
    labels: [
      { text: "route_1", dot: true, size: 18, from: 7, slide: -29 },
      { text: "Rendering", dot: "#2fd493", size: 9.5, from: 14.9, slide: 35 },
    ],
  },
];
