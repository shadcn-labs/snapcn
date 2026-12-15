"use client";

import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";
import type { ReactNode } from "react";
import {
  AbsoluteFill,
  getRemotionEnvironment,
  Img,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  mixOklch,
  resolveFont,
  type SnapCnTheme,
  useSnapCnTheme,
} from "@/lib/snap-cn-ui";
import {
  BG,
  FOLD,
  LABELS,
  PILL,
  PILL_SHIFT,
  PILL_ZOOM,
  SEND_FLASH,
  SLOTS,
  type Slot,
  SNAPCN_MARK,
  STATUS,
  STOCK,
} from "./data";

const { fontFamily: GEIST } = loadGeist("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});
const { fontFamily: GEIST_MONO } = loadGeistMono("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

const STAGE_W = 1280;
const STAGE_H = 720;
/** The shimmer clock is anchored on a measured source frame. */
const STATUS_FOLD_OFFSET = FOLD - STATUS.shimmer.at;
/** Source frames of the recording each phase spans. */
const SRC = { pull: 22, fold: FOLD, settle: 90, drift: 130, end: 144 };

export interface BuildCollageProps {
  /** The prompt in the composer. */
  prompt?: string;
  /** The status the composer folds into. */
  status?: string;
  /** Your mark beside the status, as an image URL. Wins over the snapcn mark. */
  markSrc?: string;
  /** Or the mark as a node, for code. Wins over `markSrc`. */
  mark?: ReactNode;
  /** The snapcn mark's colour (ignored for `markSrc` / `mark`). */
  markColor?: string;
  /** Pictures for the cards, any count: they repeat to fill the collage, or open a second ring. */
  images?: readonly string[];
  /**
   * The small labels, in order: the tag (a "\n" splits its two lines), two numerals,
   * the badge, three numerals hung off cards, and the "( … )" note.
   */
  labels?: readonly string[];
  /** The badge and the specks in the backdrop. Defaults to the theme's primary. */
  accent?: string;
  /** Backdrop gradient, top and bottom. Light mode defaults to the recording's. */
  background?: readonly [string, string];
  /** The faint code behind the collage. */
  code?: string;
  /** Show the code behind the collage. */
  showCode?: boolean;
  /** How far the cards orbit: 1 = as recorded, 0 = they hold where they sit at the fold. */
  drift?: number;
  /** A label from `fonts.ts` or a CSS family you have loaded. Defaults to Geist. */
  fontFamily?: string;
  /** Frames the composer takes to pull back. */
  pullBack?: number;
  /** The frame the composer folds into the status line. */
  foldAt?: number;
  /** Frames the collage drifts after it settles, before it swirls away. */
  hold?: number;
  speed?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

/** Sample a per-frame table at a fractional index; holds both ends. */
export const sample = (table: readonly number[], at: number) => {
  const x = Math.max(0, Math.min(at, table.length - 1));
  const i = Math.floor(x);
  const a = table[i] ?? 0;
  return a + ((table[i + 1] ?? a) - a) * (x - i);
};

/**
 * Which frame of the recording an out frame shows. The pull-back, the hold before
 * the fold and the drift after it stretch to their knobs; the swirls play 1:1.
 */
export const sourceFrame = (
  t: number,
  pullBack = SRC.pull,
  foldAt = SRC.fold,
  hold = SRC.drift - SRC.settle,
) => {
  const pull = Math.max(1, pullBack);
  const fold = Math.max(pull + 1, foldAt);
  const keys: [number, number][] = [
    [0, 0],
    [pull, SRC.pull],
    [fold, SRC.fold],
    [fold + SRC.settle - SRC.fold, SRC.settle],
    [fold + SRC.settle - SRC.fold + Math.max(1, hold), SRC.drift],
    [
      fold + SRC.settle - SRC.fold + Math.max(1, hold) + SRC.end - SRC.drift,
      SRC.end,
    ],
  ];
  if (t <= 0) return 0;
  for (let k = 1; k < keys.length; k++) {
    const [t1, s1] = keys[k] as [number, number];
    const [t0, s0] = keys[k - 1] as [number, number];
    if (t <= t1) return s0 + ((t - t0) / (t1 - t0)) * (s1 - s0);
  }
  return SRC.end + (t - (keys[keys.length - 1]?.[0] ?? 0));
};

/** Total out frames for a set of timing knobs. */
export const buildCollageDuration = (
  pullBack = SRC.pull,
  foldAt = SRC.fold,
  hold = SRC.drift - SRC.settle,
) =>
  Math.round(
    Math.max(Math.max(1, pullBack) + 1, foldAt) +
      SRC.settle -
      SRC.fold +
      Math.max(1, hold) +
      SRC.end -
      SRC.drift +
      1,
  );

/**
 * Which picture each card shows. Fewer pictures than cards repeat in order; more
 * open a second ring of cards (the same paths, turned half a step and set back).
 */
export const assignImages = (count: number, slots: number) => {
  const n = Math.max(1, count);
  const rings = Math.max(1, Math.ceil(n / slots));
  const out: { slot: number; ring: number; image: number }[] = [];
  for (let ring = 0; ring < rings; ring++) {
    for (let s = 0; s < slots; s++) {
      const k = ring * slots + s;
      if (ring > 0 && k >= n) break;
      out.push({ slot: s, ring, image: k % n });
    }
  }
  return out;
};

/** Per-kind type: the size, weight and face of each label, and where its ink sits in its box. */
const LABEL_TYPE = {
  num: { size: 15, weight: 400, mono: false },
  tag: { size: 13, weight: 700, mono: true },
  sub: { size: 8.5, weight: 500, mono: true },
  note: { size: 13, weight: 400, mono: true },
  badge: { size: 11, weight: 700, mono: true },
} as const;
/** Ink bottom above the box bottom, and ink right inside the box right, per kind (measured on Geist). */
const LABEL_INK = {
  num: [1.6, 0.6],
  tag: [3, -0.6],
  sub: [2, -0.6],
  note: [3.3, 0.5],
  badge: [0, 0],
} as const;
/** The shipped label copy, in the order of `LABELS`. */
const LABEL_TEXT = [
  "LISBON\nDAY 01",
  "05",
  "03",
  "1",
  "02",
  "04",
  "shot, 0.22",
  "03",
];

/** The shipped backdrop code: the app being built. Same shape as the recording's (15 lines, blanks in place). */
const CODE = `const clips = await load("trip/");
const beats = detect(track, { bpm: 112 });
const cutMs = (60_000 / 112) / 2;

let shot = 0;

const reel = onEveryBeat(() => {
  const clip = clips[shot];

  if (clip !== null) {
    place(clip, 2);
  }

  shot = (shot + 1) % clips.length;
}, cutMs);`;

/** The code backdrop: two copies of the code, screen-fixed, whose characters fade in at random from just after the fold. */
const CODE_BLOCKS = [
  { x: 30, line0: -44.25 },
  { x: 870, line0: 408 },
] as const;
const CODE_TYPE = {
  size: 17,
  pitch: 22.75,
  indent: 5,
  from: 58,
  span: 60,
  density: 0.72,
};

/** A stable 0..1 hash per character cell. */
const cellHash = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const CodeBackdrop: React.FC<{
  code: string;
  s: number;
  color: string;
  face: string;
}> = ({ code, s, color, face }) => {
  const shown =
    Math.max(0, Math.min(1, (s - CODE_TYPE.from) / CODE_TYPE.span)) *
    CODE_TYPE.density;
  if (shown <= 0) return null;
  const lines = code.split("\n");
  return (
    <>
      {CODE_BLOCKS.map((b, bi) => (
        <div
          key={b.x}
          style={{
            position: "absolute",
            left: b.x,
            top: b.line0 - CODE_TYPE.pitch / 2,
            fontFamily: face,
            fontSize: CODE_TYPE.size,
            lineHeight: `${CODE_TYPE.pitch}px`,
            color,
            whiteSpace: "pre",
          }}
        >
          {lines.map((line, li) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional
            <div key={li} style={{ height: CODE_TYPE.pitch }}>
              {Array.from(line).map((ch, ci) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: characters are positional
                  key={ci}
                  style={{
                    opacity: cellHash(li + bi * 50, ci) < shown ? 1 : 0,
                  }}
                >
                  {ch}
                </span>
              ))}
            </div>
          ))}
        </div>
      ))}
    </>
  );
};

/** The composer never grows past this; a longer prompt ends in an ellipsis. */
const PILL_MAX_W = 1120;
/** Room kept right of the prompt for the mic and send buttons. */
const PILL_PAD_R = 110;
/** Width of the right-hand control strip (mic + send), measured from the pill's right end. */
const PILL_RIGHT = 120;
/** Where the status group rests (the frame its slide settles on), for the per-frame offsets. */
const STATUS_REST = 44;
const markRestX = STATUS.markX[STATUS_REST] ?? 0;
const markRestY = STATUS.markY[STATUS_REST] ?? 0;
const textRestX = STATUS.textX[STATUS_REST] ?? 0;

/** The badge box, px. */
const BADGE = { w: 22, h: 19, radius: 3 };
/** The tag's second line sits this far below its first (ink bottom to ink bottom). */
const TAG_SUB_DROP = 11;
/** The note: its parentheses' size, the room inside them, and where its ink lands in its box. */
const NOTE = { paren: 21, gap: 14, lead: 4, drop: 0, bear: 3.5 };
/** Frames between characters as a label types on or off. */
const TYPE_STEP = 1.5;

/** A stable shuffle rank for character `i` of `n` in label `seed`: the order the characters land in. */
export const charRank = (seed: number, i: number, n: number) => {
  const h = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  let rank = 0;
  for (let k = 0; k < n; k++)
    if (h(k) < h(i) || (h(k) === h(i) && k < i)) rank++;
  return rank;
};

/** Which characters of an `n`-letter label show at source frame `s`: they land one by one in a shuffled order, and leave the same way. */
export const typed = (
  n: number,
  seed: number,
  s: number,
  from: number,
  to: number,
) =>
  Array.from({ length: n }, (_, i) => {
    const r = charRank(seed, i, n);
    return s >= from + r * TYPE_STEP && s < to - (n - 1 - r) * TYPE_STEP;
  });

/** Right-aligned label text whose ink right/bottom lands on (x, y). Hidden characters keep their room. */
const LabelText: React.FC<{
  text: string;
  shown: readonly boolean[];
  kind: keyof typeof LABEL_TYPE;
  color: string;
  face: string;
  x: number;
  y: number;
}> = ({ text, shown, kind, color, face, x, y }) => {
  const k = LABEL_TYPE[kind];
  const [drop, bear] = LABEL_INK[kind];
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        fontFamily: k.mono ? GEIST_MONO : face,
        fontSize: k.size,
        fontWeight: k.weight,
        lineHeight: `${k.size}px`,
        color,
        whiteSpace: "pre",
        textRendering: "geometricPrecision",
        transform: `translate(${x + bear}px, ${y + drop}px) translate(-100%, -100%)`,
      }}
    >
      {Array.from(text).map((ch, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: characters repeat; their place is their identity
        <span key={i} style={{ opacity: shown[i] ? 1 : 0 }}>
          {ch}
        </span>
      ))}
    </div>
  );
};

const MarkSvg: React.FC<{ size: number; color: string }> = ({
  size,
  color,
}) => (
  <svg
    width={size}
    height={(size * SNAPCN_MARK.height) / SNAPCN_MARK.width}
    viewBox={`0 0 ${SNAPCN_MARK.width} ${SNAPCN_MARK.height}`}
    style={{ display: "block" }}
    aria-hidden
  >
    {SNAPCN_MARK.shapes.map((d) => (
      <path key={d} d={d} fill={color} fillRule="evenodd" />
    ))}
  </svg>
);

const D = STATUS.dots;
const SH = STATUS.shimmer;

/** A status dot's centre (stage y) at a source frame: each dips in turn, a beat behind the last. */
export const dotY = (s: number, k: number) =>
  D.mid + D.amp * Math.cos((2 * Math.PI * (s - D.peak - k * D.lag)) / D.period);

/** The shimmer's leading edge, px from the word's left, at `f` frames past the fold. */
export const shimmerEdge = (f: number) => {
  const run = SH.speed * (f + STATUS_FOLD_OFFSET) + SH.phase;
  return SH.start + (((run % SH.span) + SH.span) % SH.span);
};

const shimmer = (f: number, ink: string, light: string) => {
  const c = shimmerEdge(f);
  return `linear-gradient(90deg, ${ink} ${c - SH.tail}px, ${light} ${c - SH.tail + SH.ramp}px, ${light} ${c - SH.head}px, ${ink} ${c}px)`;
};

/** A card: its box rides the measured path; the picture inside drifts on its own. */
/** A slot's path about the stage centre in polar form, angle unwrapped frame to frame. */
type Path = { readonly cx: readonly number[]; readonly cy: readonly number[] };
const polarCache = new WeakMap<Path, { r: number[]; th: number[] }>();
const polar = (path: Path) => {
  let p = polarCache.get(path);
  if (!p) {
    const r: number[] = [];
    const th: number[] = [];
    path.cx.forEach((x, i) => {
      const dx = x - STAGE_W / 2;
      const dy = (path.cy[i] ?? 0) - STAGE_H / 2;
      const a = Math.atan2(dy, dx);
      const prev = th[i - 1];
      r.push(Math.hypot(dx, dy));
      th.push(
        prev === undefined
          ? a
          : prev + Math.atan2(Math.sin(a - prev), Math.cos(a - prev)),
      );
    });
    p = { r, th };
    polarCache.set(path, p);
  }
  return p;
};

/** A point on a path at `at` frames in, its orbit scaled by `drift` about where it sits at frame `ref`. */
const orbit = (
  path: Path,
  at: number,
  ref: number,
  drift: number,
  turn = 0,
  out = 1,
) => {
  const { r, th } = polar(path);
  const k = Math.max(0, Math.min(ref, r.length - 1));
  const r0 = sample(r, k);
  const t0 = sample(th, k);
  const rr = r0 > 0 ? r0 * (sample(r, at) / r0) ** drift : sample(r, at);
  const tt = t0 + (sample(th, at) - t0) * drift + turn;
  return {
    x: STAGE_W / 2 + rr * out * Math.cos(tt),
    y: STAGE_H / 2 + rr * out * Math.sin(tt),
  };
};

/**
 * Where a card is at source frame `s`: centre and width, stage px.
 * `drift` scales how far it orbits from where it sits at the fold (1 = as recorded).
 * Ring 1+ cards ride the same paths turned half a step, further out and smaller.
 */
export const slotBox = (slot: Slot, s: number, ring = 0, drift = 1) => {
  const p = orbit(
    slot,
    s - slot.from,
    FOLD - slot.from,
    drift,
    ring * (Math.PI / SLOTS.length),
    ring ? 1.12 : 1,
  );
  return {
    cx: p.x,
    cy: p.y,
    w: sample(slot.w, s - slot.from) * (ring ? 0.78 : 1),
  };
};

const Card: React.FC<{
  slot: Slot;
  s: number;
  src: string;
  ring: number;
  drift: number;
}> = ({ slot, s, src, ring, drift }) => {
  if (s < slot.from || s > slot.to + 0.5) return null;
  const { cx, cy, w } = slotBox(slot, s, ring, drift);
  const W = slot.W;
  const H = W / slot.aspect;
  // the picture's own drift: content at u (card widths about the centre) shows at zoom·e^(i·rot)·u + pan
  const k = slot.kb;
  const zoom = sample(k.zoom, s - k.from);
  const rot = sample(k.rot, s - k.from);
  const px = sample(k.panX, s - k.from);
  const py = sample(k.panY, s - k.from);
  const [x0, y0, x1, y1] = slot.cover;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: H,
        overflow: "hidden",
        transformOrigin: "0 0",
        transform: `translate(${cx - w / 2}px, ${cy - w / slot.aspect / 2}px) scale(${w / W})`,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: W / 2 + x0 * W,
          top: H / 2 + y0 * W,
          width: (x1 - x0) * W,
          height: (y1 - y0) * W,
          transformOrigin: `${-x0 * W}px ${-y0 * W}px`,
          transform: `translate(${px * W}px, ${py * W}px) rotate(${rot}deg) scale(${zoom})`,
        }}
      >
        <Img
          src={src}
          style={{
            display: "block",
            width: "100%",
            height: "100%",
            maxWidth: "none",
            objectFit: "cover",
          }}
        />
      </div>
    </div>
  );
};

/**
 * Build Collage: a composer pill pulls back from a close-up while picture cards and
 * small labels drop in around it; the collage swirls, the pill slides into the fold
 * and comes back as a "Building ···" status beside your mark, and the cards keep
 * orbiting outward over faint code.
 *
 * Every motion is a measured table from a 1280x720 30fps screen recording
 * (data.ts, fitted by tmp/build-collage/fit): each card's centre and width per frame,
 * the picture's own drift inside it, the pill's zoom and slide, the status line's
 * slide, shimmer and dots, and the free labels' paths. Nothing is eased by hand.
 * One clock drives it all: `source` is a frame of that recording, and the timing
 * knobs only remap which frame plays when.
 *
 * Pictures fill the nine measured slots in order and repeat if there are fewer;
 * more than nine open a second ring on the same paths, turned half a step, set
 * further out and drawn smaller, so 4 or 14 pictures both read as one collage.
 */
export const BuildCollageScene: React.FC<
  BuildCollageProps & { source: number }
> = ({
  source: s,
  prompt = "Make a video of my trip",
  status = "Building",
  markSrc,
  mark,
  markColor = "#1d6bff",
  images = STOCK,
  labels = LABEL_TEXT,
  accent,
  background,
  code = CODE,
  showCode = true,
  drift = 1,
  fontFamily,
  theme,
  mode,
}) => {
  const t = useSnapCnTheme(theme, mode);
  const { width, height } = useVideoConfig();
  const u = Math.min(width / STAGE_W, height / STAGE_H);
  const face = resolveFont(fontFamily) ?? resolveFont(t.fontFamily) ?? GEIST;
  const dark = mode === "dark";
  const bgTop = background?.[0] ?? (dark ? t.card : BG.top);
  const bgBottom = background?.[1] ?? (dark ? t.background : BG.bottom);
  const accentColor = accent ?? t.primary;
  const list = images.length ? images : STOCK;
  const cards = assignImages(list.length, SLOTS.length);
  const rendering = getRemotionEnvironment().isRendering;

  const folded = s >= FOLD;
  const zoom = sample(PILL_ZOOM, s);
  const pillFill = dark ? t.card : PILL.fill;
  const ink = t.foreground;
  const shimmerInk = mixOklch(ink, dark ? t.background : BG.bottom, SH.lift);
  const subInk = mixOklch(ink, dark ? t.background : BG.bottom, 0.5);

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${bgTop}, ${bgBottom})`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: (width - STAGE_W * u) / 2,
          top: (height - STAGE_H * u) / 2,
          width: STAGE_W,
          height: STAGE_H,
          transformOrigin: "0 0",
          transform: `scale(${u})`,
        }}
      >
        {showCode && code ? (
          <CodeBackdrop
            code={code}
            s={s}
            face={face}
            color={dark ? mixOklch(bgBottom, ink, 0.07) : t.card}
          />
        ) : null}
        {cards
          .slice()
          .sort(
            (a, b) =>
              a.ring - b.ring ||
              (SLOTS[a.slot]?.z ?? 0) - (SLOTS[b.slot]?.z ?? 0),
          )
          .map(({ slot, ring, image }) => {
            const sl = SLOTS[slot];
            if (!sl) return null;
            return (
              <Card
                key={`${slot}-${ring}`}
                slot={sl}
                s={s}
                ring={ring}
                drift={drift}
                src={list[image] ?? ""}
              />
            );
          })}

        {LABELS.map((L, i) => {
          const text = labels[i] ?? "";
          if (!text || s < L.from || s > L.to + 0.5) return null;
          const seed = i + 1;
          let x: number;
          let y: number;
          if (L.slot !== undefined) {
            const sl = SLOTS[L.slot];
            if (!sl || s < sl.from || s > sl.to + 0.5) return null;
            const b = slotBox(sl, s, 0, drift);
            x = b.cx + b.w / 2 + (L.dx ?? 0);
            y = b.cy - b.w / sl.aspect / 2 + (L.dy ?? 0);
          } else {
            const p = orbit(
              { cx: L.cx ?? [], cy: L.cy ?? [] },
              s - L.from,
              FOLD - L.from,
              drift,
            );
            x = p.x;
            y = p.y;
          }
          // free labels type on and off; the ones hung off a card arrive with it
          const free = L.slot === undefined;
          const on = (n: number, k: number, from: number, to: number) =>
            free
              ? typed(n, seed * 7 + k, s, from, to)
              : Array.from({ length: n }, () => true);
          if (L.kind === "badge") {
            return (
              <div
                key={L.kind + String(i)}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: BADGE.w,
                  height: BADGE.h,
                  borderRadius: BADGE.radius,
                  background: accentColor,
                  color: t.primaryForeground,
                  fontFamily: GEIST_MONO,
                  fontSize: LABEL_TYPE.badge.size,
                  fontWeight: LABEL_TYPE.badge.weight,
                  lineHeight: `${BADGE.h}px`,
                  textAlign: "center",
                  textRendering: "geometricPrecision",
                  transform: `translate(${x - BADGE.w}px, ${y - BADGE.h}px)`,
                }}
              >
                {text}
              </div>
            );
          }
          if (L.kind === "tag") {
            const [main = "", sub = ""] = text.split("\n");
            return (
              <div key={L.kind + String(i)}>
                <LabelText
                  text={main}
                  shown={on(main.length, 1, L.from, L.to - 4)}
                  kind="tag"
                  color={ink}
                  face={face}
                  x={x}
                  y={y}
                />
                <LabelText
                  text={sub}
                  shown={on(sub.length, 2, L.from + 3.5, L.to)}
                  kind="sub"
                  color={subInk}
                  face={face}
                  x={x}
                  y={y + TAG_SUB_DROP}
                />
              </div>
            );
          }
          if (L.kind === "note") {
            return (
              <div
                key={L.kind + String(i)}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: NOTE.gap,
                  height: NOTE.paren,
                  fontFamily: GEIST_MONO,
                  color: ink,
                  whiteSpace: "pre",
                  textRendering: "geometricPrecision",
                  transform: `translate(${x + NOTE.bear}px, ${y + NOTE.drop}px) translate(-100%, -100%)`,
                }}
              >
                <span
                  style={{
                    fontSize: NOTE.paren,
                    fontWeight: 300,
                    lineHeight: 1,
                  }}
                >
                  (
                </span>
                <span
                  style={{
                    fontSize: LABEL_TYPE.note.size,
                    lineHeight: 1,
                    marginLeft: NOTE.lead,
                  }}
                >
                  {text}
                </span>
                <span
                  style={{
                    fontSize: NOTE.paren,
                    fontWeight: 300,
                    lineHeight: 1,
                  }}
                >
                  )
                </span>
              </div>
            );
          }
          return (
            <LabelText
              key={L.kind + String(i)}
              text={text}
              shown={on(text.length, 0, L.from, L.to)}
              kind="num"
              color={ink}
              face={face}
              x={x}
              y={y}
            />
          );
        })}

        {!folded ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              display: "flex",
              boxSizing: "border-box",
              // the composer is as wide as the recording's until the prompt needs more
              minWidth: PILL.w,
              maxWidth: PILL_MAX_W,
              height: PILL.h,
              paddingLeft: PILL.text.x,
              paddingRight: PILL_PAD_R,
              borderRadius: PILL.h / 2,
              background: pillFill,
              // a hairline ring and a soft drop, the way a shadcn input sits on the page
              boxShadow: `0 0 0 1px ${dark ? t.border : PILL.ring}${dark ? "" : `, ${PILL.shadow}`}`,
              transformOrigin: `50% ${PILL.origin - PILL.cy + PILL.h / 2}px`,
              transform: `translate(${PILL.cx + sample(PILL_SHIFT, s)}px, ${PILL.cy}px) translate(-50%, -50%) scale(${1 + PILL.zoomX * (zoom - 1)}, ${zoom})`,
              ...(rendering ? null : { willChange: "transform" as const }),
            }}
          >
            <div
              style={{
                position: "absolute",
                left: PILL.plus.cx - PILL.plus.d / 2,
                top: PILL.h / 2 - PILL.plus.d / 2,
                width: PILL.plus.d,
                height: PILL.plus.d,
                borderRadius: "50%",
                border: `${PILL.plus.ring}px solid ${dark ? t.border : PILL.plus.ringColor}`,
                boxSizing: "border-box",
              }}
            />
            <svg
              width={PILL.plus.cx * 2}
              height={PILL.h}
              style={{ position: "absolute", left: 0, top: 0 }}
              aria-hidden
            >
              <g
                stroke={ink}
                strokeWidth={PILL.plus.stroke}
                strokeLinecap="round"
              >
                <line
                  x1={PILL.plus.cx - PILL.plus.arm}
                  x2={PILL.plus.cx + PILL.plus.arm}
                  y1={PILL.h / 2}
                  y2={PILL.h / 2}
                />
                <line
                  x1={PILL.plus.cx}
                  x2={PILL.plus.cx}
                  y1={PILL.h / 2 - PILL.plus.arm}
                  y2={PILL.h / 2 + PILL.plus.arm}
                />
              </g>
            </svg>
            <svg
              // mic and send hang off the right end, so a longer prompt pushes them out
              width={PILL_RIGHT}
              height={PILL.h}
              viewBox={`${PILL.w - PILL_RIGHT} 0 ${PILL_RIGHT} ${PILL.h}`}
              style={{ position: "absolute", right: 0, top: 0 }}
              aria-hidden
            >
              <g
                transform={`translate(${PILL.mic.cx} ${PILL.h / 2 + PILL.mic.dy}) scale(${PILL.mic.scale})`}
                fill={ink}
                stroke={ink}
              >
                <rect
                  x={-4}
                  y={-11}
                  width={8}
                  height={14}
                  rx={4}
                  stroke="none"
                />
                <path
                  d="M-7 -1 A7 7 0 0 0 7 -1"
                  fill="none"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                />
                <line
                  x1={0}
                  y1={6}
                  x2={0}
                  y2={10}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                />
              </g>
              <circle
                cx={PILL.send.cx}
                cy={PILL.h / 2}
                r={PILL.send.d / 2}
                fill={mixOklch(
                  ink,
                  pillFill,
                  PILL.send.flash * sample(SEND_FLASH, s),
                )}
              />
              <g
                transform={`translate(${PILL.send.cx} ${PILL.h / 2})`}
                stroke={pillFill}
                strokeWidth={PILL.send.stroke}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              >
                <line x1={0} y1={PILL.send.arm} x2={0} y2={-PILL.send.arm} />
                <polyline
                  points={`${-PILL.send.head},${-PILL.send.arm + PILL.send.head} 0,${-PILL.send.arm} ${PILL.send.head},${-PILL.send.arm + PILL.send.head}`}
                />
              </g>
            </svg>
            <div
              style={{
                marginTop: PILL.text.baseline - PILL.text.size,
                height: PILL.text.size * 1.25,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                lineHeight: `${PILL.text.size}px`,
                fontFamily: face,
                fontWeight: PILL.text.weight,
                fontSize: PILL.text.size,
                letterSpacing: `${PILL.text.tracking}em`,
                color: ink,
                whiteSpace: "nowrap",
                textRendering: "geometricPrecision",
              }}
            >
              {prompt}
            </div>
          </div>
        ) : (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              display: "flex",
              alignItems: "flex-start",
              // the mark, the word and its dots sit as one group about the anchor
              transform: `translate(${STATUS.anchor}px, ${STATUS.baseline - STATUS.size}px) translateX(-50%)`,
            }}
          >
            <div
              style={{
                display: "flex",
                height: STATUS.mark,
                marginTop:
                  markRestY - (STATUS.baseline - STATUS.size) - STATUS.mark / 2,
                transform: `translate(${sample(STATUS.markX, s - FOLD) - markRestX}px, ${sample(STATUS.markY, s - FOLD) - markRestY}px)`,
              }}
            >
              {mark ??
                (markSrc ? (
                  <Img
                    src={markSrc}
                    style={{
                      display: "block",
                      height: STATUS.mark,
                      width: "auto",
                      maxWidth: "none",
                    }}
                  />
                ) : (
                  <MarkSvg
                    size={
                      (STATUS.mark * SNAPCN_MARK.width) / SNAPCN_MARK.height
                    }
                    color={markColor}
                  />
                ))}
            </div>
            <div
              style={{
                marginLeft: STATUS.gap,
                lineHeight: `${STATUS.size}px`,
                fontFamily: face,
                fontWeight: STATUS.weight,
                fontSize: STATUS.size,
                letterSpacing: `${STATUS.tracking}em`,
                color: ink,
                whiteSpace: "nowrap",
                textRendering: "geometricPrecision",
                transform: `translateX(${sample(STATUS.textX, s - FOLD) - textRestX}px)`,
              }}
            >
              <span
                style={{
                  // the shimmer: a lighter band sweeps the word, left to right, on a loop
                  backgroundImage: shimmer(s - FOLD, ink, shimmerInk),
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                {status}
              </span>
              <span
                style={{
                  position: "relative",
                  display: "inline-block",
                  verticalAlign: "top",
                  width: D.x[2] - D.x[0] + D.d,
                  height: STATUS.size,
                  marginLeft: D.gap - D.d / 2,
                  opacity: s >= FOLD + 1 ? 1 : 0,
                }}
              >
                {D.x.map((x, k) => (
                  <span
                    key={x}
                    style={{
                      position: "absolute",
                      left: x - D.x[0],
                      top: 0,
                      width: D.d,
                      height: D.d,
                      borderRadius: "50%",
                      background: ink,
                      transform: `translateY(${dotY(s, k) - (STATUS.baseline - STATUS.size) - D.d / 2}px)`,
                    }}
                  />
                ))}
              </span>
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

export const BuildCollage: React.FC<BuildCollageProps> = ({
  speed = 1,
  pullBack,
  foldAt,
  hold,
  ...props
}) => {
  const frame = useCurrentFrame() * speed;
  return (
    <BuildCollageScene
      {...props}
      source={sourceFrame(frame, pullBack, foldAt, hold)}
    />
  );
};

export default BuildCollage;
