/**
 * Every number here was measured off a 1280x720, 30fps recording. The sequencer is
 * drawn in its own px ("panel px"): the close-up's last frame, where one panel px is
 * one frame px. The app window is drawn in the same px, so the one sequencer sits
 * in both shots unscaled and only the cameras differ.
 */

/** The close-up runs this many frames, then the app window. */
export const CLOSEUP_FRAMES = 37;
export const WINDOW_FRAMES = 44;

// --- The sequencer panel ----------------------------------------------------

/** The hardware panel: outer box, its 2px rim, and the inner plate's hairline. */
export const PANEL = {
  w: 1133.5,
  h: 634.1,
  radius: 12,
  rim: 2,
  /** Inner plate hairline, centred this far in from the outer edge. */
  inset: 14.6,
  innerRadius: 4,
  innerLine: 1.4,
} as const;

/** Content box every row is laid into: header, lane, divider, pads, footer. */
export const CONTENT = { x0: 21.46, x1: 1113.2 } as const;

/** Mono type: 11px caps tracked out, the lane's row letters at 20px. */
export const MONO = {
  size: 11.08,
  tracking: 0.0688,
  headerBase: 33.92,
  footerBase: 611.81,
} as const;

/** The white lane the notes are written into. */
export const LANE = {
  x0: 22.56,
  x1: 1110.3,
  y0: 105.59,
  y1: 297.26,
  /** Row hairlines: their centres, and the 1000px run they cover. */
  rows: [141.65, 179.75, 217.95, 259.65],
  lineX0: 93.8,
  lineX1: 1093.8,
  /** Step 0's x and the width of one 16th. */
  step0: 119.86,
  step: 53.27,
  /** Beat lines every 4 steps, 8th lines between them, this tall. */
  gridY0: 117.6,
  gridY1: 292.2,
  label: { x: 50.51, size: 20, drop: 6.98 },
} as const;

/** A note: 10.3 x 14.2 when committed, drafted at 0.8 of that. */
export const NOTE = { w: 10.3, h: 14.2, radius: 2.2, draft: 0.8 } as const;

/** The playhead: a 2px bar, this tall, moving 0.0730 steps a frame. */
export const PLAYHEAD = {
  w: 2,
  y0: 115.79,
  y1: 286.16,
  /** Steps per second, and where it stands on the close-up's first frame. */
  speed: 2.1906,
  start: -0.0297,
} as const;

/** The status line under the lane and its 12-segment meter. */
export const STATUS = {
  x: 50.57,
  base: 321.18,
  size: 15.35,
  tracking: 0.158,
  meterX1: 1093.8,
  meterY: 314.45,
  meterSize: 3.6,
  meterPitch: 7.15,
  meterCount: 12,
  meterOn: 7,
} as const;

/** The hairline between lane and pads. */
export const DIVIDER = { y: 366.15, w: 1.6 } as const;

/** Pads: 16 a row, 4 rows; outer hairline box and the bar inside it. */
export const PADS = {
  x0: 57.18,
  pitchX: 66.39,
  w: 58.82,
  y0: 423.8,
  pitchY: 30.84,
  h: 23.19,
  /** Unlit bar inset from the box; lit bar inset (it swells as it lights). */
  bar: { ix: 4.25, iy: 6.2, radius: 2 },
  lit: { ix: 3.3, iy: 5.9, radius: 2.4 },
  label: { x: 32.6, size: 11, base: 439.38 },
} as const;

/** Frames between one hit and the next along a row, writing and lighting. */
export const NOTE_GAP = 2;

/**
 * A pad lights in two moves: its bar takes the row colour over `fade` frames (a
 * straight ramp, already a third done on the frame it shows), then swells to the
 * lit size from `growAt` frames in, settling with a time constant of `grow` frames.
 */
export const LIGHT = { fade: 3, growAt: 2, grow: 1 } as const;

// --- The cameras -------------------------------------------------------------

/**
 * Close-up camera, per frame: scale and the shift of the panel's frame-36 pixel
 * grid (x_i = s * x_36 + tx). It sweeps up onto the lane, then starts to pull back.
 */
export const CAM_CLOSEUP = {
  s: [
    1.07221, 1.07219, 1.07217, 1.07217, 1.07218, 1.07217, 1.07219, 1.07216,
    1.07213, 1.07212, 1.07215, 1.07217, 1.07218, 1.07219, 1.07216, 1.07214,
    1.07214, 1.07213, 1.07205, 1.0719, 1.07163, 1.07122, 1.07066, 1.0699,
    1.06894, 1.06772, 1.06626, 1.06445, 1.0622, 1.0594, 1.0559, 1.0516, 1.0462,
    1.0393, 1.0301, 1.0177, 1,
  ],
  tx: [
    -46.14614, -46.1474, -46.14499, -46.14128, -46.14028, -46.1374, -46.14788,
    -46.15344, -46.15226, -46.15589, -46.15898, -46.15404, -46.15519, -46.15344,
    -46.14235, -46.14284, -46.14927, -46.14296, -46.10124, -46.00283, -45.8264,
    -45.55968, -45.19832, -44.71214, -44.10304, -43.3263, -42.37577, -41.20439,
    -39.75599, -37.9555, -35.7318, -32.9981, -29.5472, -25.1167, -19.2742,
    -11.3323, 0,
  ],
  ty: [
    78.14, 55.3727, 39.8658, 28.4106, 19.5905, 12.4925, 6.6512, 1.828, -2.2691,
    -5.7209, -8.7075, -11.3346, -13.5524, -15.5277, -17.1349, -18.6186,
    -19.9179, -20.9493, -21.9264, -22.6893, -23.3008, -23.6929, -24.01,
    -24.1148, -24.1279, -23.902, -23.5888, -23.0349, -22.325, -21.3565, -20.071,
    -18.5549, -16.6033, -14.1484, -10.8294, -6.3683, 0,
  ],
  /** Where the panel's origin sits in the frame-36 grid. */
  origin: [72.89, 42.85],
} as const;

// --- Reference content ----------------------------------------------------------

export interface SequencerTrack {
  /** One letter reads best: it sits in a 20px column. */
  label: string;
  color: string;
  /** 16 steps, `x` (or any non-`.`/`-`/space) is a hit: `"x..x...x..x...x."`. */
  steps: string;
  /** Per hit, in steps: how far off the grid it lands. Left out, swing only. */
  nudge?: number[];
  /** Frame (close-up clock) each hit is written into the lane: one, or one per hit. */
  writeAt?: number | number[];
  /** Frame each hit's pad lights and its note commits. */
  lightAt?: number | number[];
}

/** The pattern on screen: hits, their feel, and when each was written and lit. */
export const DEFAULT_PATTERN: SequencerTrack[] = [
  {
    label: "K",
    color: "#ff6600",
    steps: "x..x...x..x...x.",
    nudge: [0.145, 0.543, 0.298, 0.161, 0.028],
    writeAt: 6,
    lightAt: 7,
  },
  {
    label: "S",
    color: "#ff9700",
    steps: "....x......xx...",
    nudge: [-0.26, 0.071, -0.1875],
    writeAt: 12,
    lightAt: 13,
  },
  {
    label: "H",
    color: "#00cb72",
    steps: "x.x.x.x.x.x.x.xx",
    nudge: [0, 0, 0, 0, 0, 0, 0, 0, 0.229],
    writeAt: [-4, -2, 4, 6, 8, 10, 12, 14, 16],
    lightAt: [1, 3, 5, 7, 10.5, 13, 15, 17, 19],
  },
  {
    label: "C",
    color: "#1185fc",
    steps: "x......x..x...x.",
    nudge: [0.174, 0.448, 0.245, 0.243],
    writeAt: 4,
    lightAt: 18,
  },
];

// --- The app window ----------------------------------------------------------

/**
 * The desktop app, in the same px as the sequencer (it sits in it unscaled at
 * `WIN.seq`). Measured on the window shot's first frame, where one window px is
 * 0.49821 frame px.
 */
export const WIN = {
  w: 1756.3,
  h: 1184.2,
  radius: 10,
  sidebar: 363.3,
  topbar: 96.3,
  lights: { x: [44.7, 74.3, 103.4], y: 35.6, r: 8 },
  toggle: { x: 287, y: 35.1 },
  plus: { x: 331.2, y: 35.1 },
  search: {
    x: 24.6,
    y: 75.3,
    w: 318.6,
    h: 41.1,
    radius: 10,
    icon: 50.2,
    textX: 69.2,
    base: 104.3,
    size: 19.9,
  },
  section: { x: 23.8, size: 18.2, toFirst: 43.8, after: 72.4 },
  rows: {
    first: 189.4,
    pitch: 76.5,
    nameX: 105.4,
    nameSize: 21,
    subGap: 28,
    subSize: 19.5,
    subRight: 340.9,
    avatarX: 62.2,
    avatarDy: 6.1,
    avatar: 52.2,
  },
  highlight: { x: 17.1, dy: -30.3, w: 333.7, h: 77.8, radius: 14.1 },
  market: { icon: 41.6, textX: 73.3, base: 1098.9, size: 19.7 },
  user: {
    avatar: 41.6,
    y: 1146.1,
    r: 18.1,
    textX: 73.3,
    base: 1151.8,
    dotX: 341.7,
    dot: 4,
  },
  back: { x: 407.5, y: 52.2, r: 23.1 },
  pill: {
    cx: 1054.8,
    y: 24.1,
    h: 53.2,
    padL: 45.2,
    gap: 22.1,
    padR: 28,
    globe: 20,
    size: 21,
  },
  more: { x: 1568.6, y: 52.2, r: 25.1 },
  share: {
    x1: 1740.3,
    y: 26.1,
    h: 52.2,
    padX: 25,
    icon: 16,
    gap: 12,
    size: 21,
  },
  logo: {
    x: 405,
    y: 111.9,
    w: 38.6,
    h: 47.6,
    radius: 4,
    bar: { x: 8.9, pitch: 8.7, w: 5.4, foot: 39.96, h: [13.4, 23.8, 31.7] },
  },
  device: {
    x: 455.6,
    labelBase: 121.4,
    base: 151.7,
    size: 32.7,
    labelSize: 10.1,
  },
  seq: { x: 396.8, y: 191.1 },
  tempo: {
    x: 1547.5,
    y: 191.7,
    w: 175.6,
    h: 187.5,
    titleBase: 212.8,
    knob: [1636.4, 275.5],
    ring: 52.2,
    disc: 32.1,
    field: { x: 1603.7, y: 335.1, w: 63.2, h: 31.1 },
  },
  cards: {
    xs: [1549.3, 1642.7],
    w: 81.3,
    rows: [390.4, 467.7],
    h: 64.2,
    dotShift: 6.4,
  },
  minis: { xs: [1545.8, 1639.2], w: 82.8, rows: [731.6, 782.8], h: 41.1 },
  micro: {
    x: 396.4,
    y: 840.4,
    w: 1326.7,
    h: 114.4,
    labelX: 410.5,
    labelBase: 896.2,
    subBase: 910.3,
    sep: 553,
    cards: [564, 854.1, 1143.1, 1432.1],
    cardW: 276,
    cardY: 849.3,
    cardH: 92.3,
    labelBase2: 888.2,
  },
  transport: {
    x: 396.4,
    y: 972.5,
    w: 632.3,
    h: 176.6,
    labelBase: 993.6,
    buttons: [411.5, 565, 719.6, 872.1],
    btnW: 143.5,
    btnY: 1004.6,
    btnH: 92.3,
  },
  knobs: {
    x: 1046.7,
    y: 972.5,
    w: 493.8,
    h: 176.6,
    xs: [1115, 1234.4, 1352.8, 1473.3],
    cy: 1044.7,
    r: 31.1,
    labelBase: 1094.9,
    valueBase: 1107,
  },
  dots: {
    x: 1558.6,
    y: 972.5,
    w: 164.6,
    h: 176.6,
    x0: 1592.7,
    y0: 1018.6,
    px: 14.2,
    py: 17.1,
    cols: 8,
    rows: 6,
  },
} as const;

/** Window camera: the frame-37 window grid is scale K at edge E; frame i maps x_i = s*x_37 + tx. */
export const WIN_K = 0.49821;
export const WIN_EDGE = [196.5, 64.5] as const;

/** The page: a cool top washing to a warm foot, as encoded. */
export const BACKDROP: [string, string] = ["#f3f5f5", "#f6f2ee"];

/** The window floats: one soft shadow, a little low. */
export const SHADOW = { blur: 60, y: 16, alpha: 0.13 } as const;

/**
 * Window camera, per frame from the cut: x_i = s * x_37 + tx on the frame-37 grid.
 * It settles back from the cut, then whips left into the next shot.
 */
export const CAM_WINDOW = {
  s: [
    1, 0.981, 0.9742, 0.9703, 0.9674, 0.9654, 0.9638, 0.9625, 0.96134, 0.9604,
    0.95957, 0.95887, 0.95828, 0.95779, 0.95735, 0.957, 0.95665, 0.95636,
    0.95611, 0.9559, 0.95568, 0.9555, 0.95533, 0.9552, 0.95509, 0.955, 0.95489,
    0.9548, 0.95472, 0.95467, 0.95462, 0.9546, 0.9545, 0.9545, 0.9545, 0.9545,
    0.9544, 0.9544, 0.9544, 0.9544, 0.9544, 0.9544, 0.9545, 0.9544,
  ],
  tx: [
    0, 12.044, 16.432, 18.97, 20.757, 22.091, 23.125, 23.939, 24.67876,
    25.27562, 25.80138, 26.23743, 26.61833, 26.9391, 27.22705, 27.47038,
    27.70148, 27.89414, 28.05695, 28.198, 28.34333, 28.4609, 28.56752, 28.65124,
    28.72252, 28.78333, 28.84514, 28.88957, 28.92371, 28.95448, 29.02338,
    28.968, 28.875, 28.175, 26.919, 24.998, 22.434, 18.916, 14.421, 8.4345,
    0.9356, -8.5745, -21.26, -38.401,
  ],
  ty: [
    0, 6.7391, 9.213, 10.629, 11.675, 12.377, 12.98, 13.432, 13.851, 14.18324,
    14.47995, 14.72514, 14.94157, 15.12, 15.28819, 15.42881, 15.56257, 15.67367,
    15.76605, 15.84257, 15.92529, 15.99119, 16.05114, 16.09857, 16.13733,
    16.17062, 16.20486, 16.22838, 16.24729, 16.25748, 16.27205, 16.28786,
    16.30714, 16.3129, 16.32286, 16.33071, 16.34286, 16.35429, 16.3631,
    16.36071, 16.35338, 16.34607, 16.34386, 16.35174,
  ],
} as const;

/** The sequencer's clock (close-up frames) on the window shot's first frame: the cut skips ahead; the playhead keeps its speed. */
export const WINDOW_CLOCK = 116.57;

/**
 * The device pane opens 3% large and settles onto `zoom` about `pivot` (window px):
 * a snap that is mostly done in a frame, then a slow tail (two decays, `amp` of
 * scale each, time constants in frames). The sidebar and title bar do not move.
 */
export const DEVICE = {
  zoom: 0.9711,
  pivot: [1062, 673],
  settle: [
    { amp: 0.0145, tau: 0.74 },
    { amp: 0.0144, tau: 5.3 },
  ],
} as const;

export interface SidebarAgent {
  name: string;
  /** The last message, one line; it truncates with an ellipsis. */
  subtitle: string;
  color: string;
  /** Section heading the agent is filed under. */
  section?: string;
  /** An avatar image (URL or data URI), drawn in the circle. */
  avatarSrc?: string;
  /** Draw the snapcn mark as the avatar. */
  mark?: boolean;
}

export const DEFAULT_AGENTS: SidebarAgent[] = [
  {
    name: "Engineer",
    subtitle: "Your Voice API site is built and deployed",
    color: "#fb6500",
    section: "Work",
  },
  {
    name: "Designer",
    subtitle: "snapcn agent: Tucker shipped the new spacing",
    color: "#935bfb",
    section: "Work",
  },
  {
    name: "Product",
    subtitle: "I fixed the timeline in Olive's roadmap",
    color: "#1581fc",
    section: "Work",
  },
  {
    name: "Work Assistant",
    subtitle: "Draft: perf, use sol to write the brief",
    color: "#04ca72",
    section: "Work",
  },
  {
    name: "snapcn",
    subtitle: "Your design next steps are ready",
    color: "#1d6bff",
    section: "Unassigned",
    mark: true,
  },
  {
    name: "Portfolio Builder",
    subtitle: "192 is merged, so the Framer site is live",
    color: "#f13797",
    section: "Unassigned",
  },
  {
    name: "Plugin Setup",
    subtitle: "Installed the Figma plugin for the team",
    color: "#05b9a2",
    section: "Unassigned",
  },
];

/** The snapcn mark, outlined. */
export const SNAPCN_MARK = {
  width: 723,
  height: 632,
  path: "M92.2 44.6C66.0 51.0 44.4 67.9 32.7 91.1C23.3 109.8 23.5 104.2 23.5 284.9C23.5 442.1 23.6 450.7 26.4 459.0C34.0 482.0 49.6 494.3 78.2 500.0C93.9 503.1 98.1 505.1 107.3 513.6C115.6 521.2 118.9 530.6 118.9 546.7C119.1 565.7 125.5 577.4 139.7 584.9L147.9 589.1L301.2 589.6C439.4 590.1 455.5 589.8 464.3 587.6C476.0 584.3 485.1 577.1 491.0 565.8L495.3 557.8L495.7 508.6C496.0 481.5 496.0 455.0 495.7 450.0L495.3 440.6L490.4 448.5C484.8 457.7 474.6 466.5 463.8 471.3L456.1 474.9L329.4 475.4C236.9 475.7 200.3 475.4 194.0 474.1C174.0 469.8 153.7 455.2 143.2 437.5C133.0 420.3 132.9 417.5 133.3 308.3L133.8 210.5L137.5 201.4C144.4 184.0 160.5 168.5 179.8 160.9L188.6 157.3L318.4 156.8C445.0 156.5 448.5 156.5 458.5 159.6C471.0 163.5 481.8 171.2 489.5 181.8L495.3 190.0L495.7 137.7C496.2 80.3 495.3 72.3 487.0 60.4C482.3 53.5 471.6 46.2 463.2 43.8C459.7 42.9 391.7 42.2 279.3 42.4C134.9 42.6 99.2 42.9 92.2 44.6ZM594.6 173.2C543.5 203.9 501.0 229.7 500.4 230.7C499.8 231.6 499.3 270.4 499.6 316.7L500.0 401.2L522.6 415.5C535.2 423.3 555.2 435.8 567.2 443.1C579.3 450.5 611.5 470.4 638.7 487.3C666.0 504.2 689.8 517.9 691.5 517.9C693.2 517.9 695.7 516.9 697.0 515.4C699.1 513.3 699.5 493.4 699.5 319.2C699.5 197.0 698.8 123.9 697.9 121.4C696.8 118.3 695.4 117.4 692.1 117.4C689.3 117.5 655.8 136.6 594.6 173.2Z",
} as const;
