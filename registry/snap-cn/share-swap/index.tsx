"use client";

import { loadFont } from "@remotion/google-fonts/Geist";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  Img,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  mixOklch,
  parseColor,
  resolveFont,
  type SnapCnTheme,
  toCss,
  useSnapCnTheme,
} from "@/lib/snap-cn-ui";
import {
  type Bezier,
  DURATION,
  ENTER_EASE,
  ENTER_FIRST,
  ENTER_SECOND,
  type Entry,
  EXIT,
  FILL,
  FIRST_STAGGER,
  GLIDE,
  GLYPH,
  HOLD_FIRST,
  HOLD_SECOND,
  INK,
  PAGE,
  PART,
  PILL,
  POP,
  PRESS,
  SECOND_STAGGER,
  TYPE,
} from "./data";

/**
 * Share Swap — a centred line builds word by word on a soft page: "Share",
 * then "with", then "teammates", each sliding in from the right on a steep
 * ease-out while the line settles on its centre. It holds; the ending swaps
 * ("teammates" out, "the" and "world" in) as the line glides to its new
 * centre. Then the words part and a black pill with a share glyph pops open
 * between "Share" and "with", is pressed (shrinks, greys), released (black),
 * and closes again as the whole line eases back toward the cut.
 *
 * Measured off a 1280x720 30fps film, frames 368–474: per-word slides fitted
 * as one bezier with per-word start/length/distance (0.1px RMS), the glide and
 * the parting as separate beziers for the lead side and the rest, the pill as
 * a 109x92 stadium with pop / press / release curves read from its area, the
 * fills as straight sRGB ramps (#141414 → #5a5a5a → #000), and the close as
 * exponential ease-ins toward the cut. Type is Geist 500 fitted to the
 * reference's SF Pro (size, tracking).
 */

const { fontFamily: GEIST, waitUntilDone: geistReady } = loadFont("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

const REF_W = 1280;
const REF_H = 720;
const REF_FPS = 30;
/** Ref-px baseline of the line (fitted on the gate: ink centroid 3.9px high at 385.5). */
const BASELINE = 381.6;

export interface ShareSwapProps {
  /** Words that stay put: the line's start. A string is split on spaces. */
  lead?: string | string[];
  /** The first ending. */
  first?: string | string[];
  /** The second ending. Words it shares with the first (from the start) stay. */
  second?: string | string[];
  /** Any node drawn inside the pill; wins over `iconPath`. */
  icon?: ReactNode;
  /** An SVG path in a 24-unit box, stroked. Defaults to the share glyph. */
  iconPath?: string;
  /** Pill fill at rest. Defaults to the theme foreground. */
  iconFill?: string;
  /** Pill fill while pressed. */
  iconPressedFill?: string;
  /** Pill fill after the press. */
  iconActiveFill?: string;
  /** The glyph's colour. */
  iconColor?: string;
  /** Press the pill once it is open. */
  press?: boolean;
  /** Close the pill and ease the line out at the end. */
  exit?: boolean;
  /** Frames the first ending holds once its last word arrives. */
  holdFirst?: number;
  /** Frames the second ending holds before the pill opens. */
  holdSecond?: number;
  /** Playback rate: 2 plays the whole scene in half the frames. */
  speed?: number;
  /** Text colour. Light mode defaults to the fitted black. */
  inkColor?: string;
  /** Page gradient, top to bottom. */
  pageColors?: [string, string];
  /** Optional image ghosting behind the line at the start (the previous shot). */
  backdrop?: string;
  /** The backdrop's opening opacity; it fades out over `backdropFrames`. */
  backdropOpacity?: number;
  backdropFrames?: number;
  /** A label from `fonts.ts` or a CSS family you have loaded. Defaults to Geist. */
  fontFamily?: string;
  fontWeight?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

// --- helpers -------------------------------------------------------------------

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (b: Bezier) => Easing.bezier(b[0], b[1], b[2], b[3]);
const words = (v: string | string[]) =>
  (Array.isArray(v) ? v : v.split(/\s+/)).map((w) => w.trim()).filter(Boolean);

/** Straight sRGB lerp — the reference's fills are CSS transitions. */
function mixRgb(a: string, b: string, t: number) {
  const x = parseColor(a);
  const y = parseColor(b);
  const k = clamp01(t);
  return toCss({
    mode: "rgb",
    r: x.r + (y.r - x.r) * k,
    g: x.g + (y.g - x.g) * k,
    b: x.b + (y.b - x.b) * k,
    alpha: 1,
  });
}

/** Exponential ease-in from `start`, reaching 1 at `end`. */
export const expIn = (t: number, start: number, end: number, rate: number) =>
  t <= start
    ? 0
    : (Math.exp(rate * (t - start)) - 1) / (Math.exp(rate * (end - start)) - 1);

/** The i-th entry of a measured list, staggered on past its end. */
export const entryAt = (list: readonly Entry[], i: number, stagger: number) => {
  const last = list[list.length - 1] as Entry;
  const e = list[i];
  return e ?? { ...last, at: last.at + stagger * (i - list.length + 1) };
};

/** The scene's beats, in 30fps frames, for a given word count and holds. */
export const schedule = (
  firstCount: number,
  secondNew: number,
  holdFirst = HOLD_FIRST,
  holdSecond = HOLD_SECOND,
) => {
  const lastFirst = entryAt(
    ENTER_FIRST,
    Math.max(0, firstCount - 1),
    FIRST_STAGGER,
  ).at;
  const swap = lastFirst + holdFirst;
  const lastSecond =
    secondNew > 0
      ? swap + entryAt(ENTER_SECOND, secondNew - 1, SECOND_STAGGER).at
      : swap;
  const part = lastSecond + holdSecond;
  const pressAt = part + PRESS.at;
  return { swap, part, pressAt, release: pressAt + PRESS.hold };
};

/** Frames at 30fps; the reference ends 31 frames after the press. */
export const shareSwapDuration = (
  firstCount = 3,
  secondNew = 2,
  holdFirst = HOLD_FIRST,
  holdSecond = HOLD_SECOND,
  speed = 1,
) =>
  Math.ceil(
    (schedule(firstCount, secondNew, holdFirst, holdSecond).pressAt +
      DURATION -
      76) /
      speed -
      1e-9,
  );

/**
 * Lefts of the words (relative to the line centre) for widths `w` and a
 * between-word `space`. With `pillAt >= 0` a slot of `slot` px opens before
 * word `pillAt`, replacing that space; returns the slot's centre too.
 */
export const layoutLine = (
  w: number[],
  space: number,
  pillAt = -1,
  slot = 0,
) => {
  const n = w.length;
  const total =
    w.reduce((a, b) => a + b, 0) +
    space * Math.max(0, n - 1) +
    (pillAt >= 0 ? slot - (pillAt > 0 && pillAt < n ? space : 0) : 0);
  let x = -total / 2;
  const lefts: number[] = [];
  let pill = 0;
  for (let i = 0; i < n; i++) {
    if (i === pillAt) {
      pill = x + slot / 2 - (i > 0 ? space : 0);
      x += slot - (i > 0 ? space : 0);
    }
    lefts.push(x);
    x += (w[i] ?? 0) + space;
  }
  if (pillAt >= n) pill = x - space + slot / 2;
  return { lefts, pill, total };
};

/** The share glyph: an open tray and an arrow out of it. */
function ShareGlyph({ path, color }: { path: string; color: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      style={{ display: "block", width: "100%", height: "100%" }}
      fill="none"
      stroke={color}
      strokeWidth={GLYPH.stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

interface Metrics {
  /** Width of each unique word at 1 px font size. */
  width: Record<string, number>;
  space: number;
  /** Baseline below the top of a line-height-1 box, at 1 px font size. */
  baseline: number;
}

const measure = (
  face: string,
  weight: number,
  list: string[],
  tracking: number,
): Metrics => {
  const P = 100;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("share-swap: no 2d context");
  ctx.font = `${weight} ${P}px ${face}`;
  ctx.letterSpacing = `${tracking * P}px`;
  const width: Record<string, number> = {};
  for (const w of list) width[w] = ctx.measureText(w).width / P;
  const m = ctx.measureText("Hg");
  const asc = m.fontBoundingBoxAscent / P;
  const desc = m.fontBoundingBoxDescent / P;
  return {
    width,
    space: ctx.measureText(" ").width / P,
    baseline: (1 - (asc + desc)) / 2 + asc,
  };
};

export function ShareSwap({
  lead = "Share",
  first = "with teammates",
  second = "with the world",
  icon,
  iconPath = GLYPH.path,
  iconFill,
  iconPressedFill,
  iconActiveFill,
  iconColor,
  press = true,
  exit = true,
  holdFirst = HOLD_FIRST,
  holdSecond = HOLD_SECOND,
  speed = 1,
  inkColor,
  pageColors,
  backdrop,
  backdropOpacity = 0.05,
  backdropFrames = 37,
  fontFamily = "Default",
  fontWeight = TYPE.weight,
  theme,
  mode = "light",
}: ShareSwapProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const f = (frame * speed * REF_FPS) / fps;
  const t = useSnapCnTheme(theme, mode);
  const dark = mode === "dark";
  const face = resolveFont(fontFamily) ?? GEIST;

  const u = Math.min(width / REF_W, height / REF_H);
  const cx = width / 2 + TYPE.dx * u;
  const cy = height / 2;
  const size = TYPE.size * u;

  const L = words(lead);
  const A = words(first);
  const B = words(second);
  let keep = 0;
  while (keep < A.length && keep < B.length && A[keep] === B[keep]) keep++;
  const all = [...L, ...A, ...B];

  // --- measure once the face is in -------------------------------------------
  const copy = all.join("\u0001");
  const key = `${face}|${fontWeight}|${copy}`;
  const [m, setM] = useState<{ key: string; v: Metrics } | null>(null);
  const [handle] = useState(() => delayRender("share-swap: measuring type"));
  useEffect(() => {
    let live = true;
    Promise.resolve(geistReady())
      .catch(() => undefined)
      .then(() => document.fonts.load(`${fontWeight} 100px ${face}`, copy))
      .catch(() => undefined)
      .then(() => {
        if (live)
          setM({
            key,
            v: measure(face, fontWeight, copy.split("\u0001"), TYPE.tracking),
          });
      });
    return () => {
      live = false;
    };
  }, [key, face, fontWeight, copy]);
  useEffect(() => {
    if (m) continueRender(handle);
  }, [m, handle]);

  // --- paint -------------------------------------------------------------------
  const ink = inkColor ?? (dark ? t.foreground : INK);
  const [pageTop, pageBottom] =
    pageColors ??
    (dark
      ? [mixOklch(t.background, t.card, 0.5), t.background]
      : theme?.background
        ? [t.background, mixOklch(t.background, t.foreground, 0.03)]
        : [PAGE.top, PAGE.bottom]);
  const fillRest = iconFill ?? (dark ? t.foreground : FILL.rest);
  const fillPressed =
    iconPressedFill ??
    (dark ? mixOklch(t.foreground, t.background, 0.45) : FILL.pressed);
  const fillActive = iconActiveFill ?? (dark ? "#ffffff" : FILL.active);
  const glyphColor = iconColor ?? (dark ? t.background : "#ffffff");

  const page = (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${pageTop}, ${pageBottom})`,
      }}
    >
      {backdrop ? (
        <Img
          src={backdrop}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            maxWidth: "none",
            opacity: backdropOpacity * (1 - clamp01(f / backdropFrames)),
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
  if (!m || m.key !== key) return page;

  // --- layout --------------------------------------------------------------------
  const M = m.v;
  const wOf = (s: string) => (M.width[s] ?? 0) * size;
  const space = M.space * size + TYPE.wordSpacing * u;
  const line1 = [...L, ...A];
  const line2 = [...L, ...B];
  const L1 = layoutLine(line1.map(wOf), space);
  const L2 = layoutLine(line2.map(wOf), space);
  const slot = (PILL.w + 2 * PILL.gap) * u + space;
  const L3 = layoutLine(line2.map(wOf), space, L.length, slot);
  const delta = (L2.lefts[0] ?? 0) - (L1.lefts[0] ?? 0);
  /** Long copy scales down to keep the widest line inside 90% of the frame. */
  const fit = Math.min(1, (0.9 * width) / Math.max(L1.total, L3.total));

  // --- timeline (30fps ref frames) -------------------------------------------------
  const newB = B.length - keep;
  const S = schedule(line1.length, newB, holdFirst, holdSecond);
  const glideFrom = S.swap - GLIDE.lead;
  const g = ease(GLIDE.ease)(clamp01((f - glideFrom) / GLIDE.frames));
  const partL = ease(PART.left.ease)(
    clamp01((f - (S.part - PART.left.lead)) / PART.left.frames),
  );
  const partR = ease(PART.right.ease)(
    clamp01((f - (S.part - PART.right.lead)) / PART.right.frames),
  );
  const close = exit
    ? clamp01(
        expIn(f - S.pressAt, EXIT.close.start, EXIT.close.end, EXIT.close.rate),
      )
    : 0;
  const shrink = exit
    ? clamp01(
        expIn(
          f - S.pressAt,
          EXIT.shrink.start,
          EXIT.shrink.end,
          EXIT.shrink.rate,
        ),
      )
    : 0;
  const lineScale = exit
    ? Math.max(
        0.5,
        1 -
          EXIT.scale.by *
            expIn(
              // held at the film's cut, so a shorter line does not keep shrinking
              Math.min(f - S.pressAt, EXIT.scale.ref),
              EXIT.scale.start,
              EXIT.scale.ref,
              EXIT.scale.rate,
            ),
      )
    : 1;

  const slide = (e: Entry, at: number) =>
    f < at
      ? null
      : e.from * u * (1 - ease(ENTER_EASE)(clamp01((f - at) / e.frames)));

  type Placed = { text: string; x: number; key: string };
  const placed: Placed[] = [];
  const place = (
    text: string,
    k: string,
    p1: number,
    p2: number,
    p3: number,
    left: boolean,
    off: number | null,
  ) => {
    if (off === null) return;
    const part = left ? partL : partR;
    const x = p1 + (p2 - p1) * g + (p3 - p2) * (part - close) + off;
    placed.push({ text, x, key: k });
  };
  // lead and first ending
  line1.forEach((w, i) => {
    const e = entryAt(ENTER_FIRST, i, FIRST_STAGGER);
    const off = slide(e, e.at);
    const p1 = L1.lefts[i] ?? 0;
    const isLead = i < L.length;
    const kept = isLead || i - L.length < keep;
    if (!kept && f >= S.swap) return;
    const p2 = kept ? (L2.lefts[i] ?? 0) : p1 + delta;
    const p3 = kept ? (L3.lefts[i] ?? 0) : p2;
    place(w, `a${i}`, p1, p2, p3, isLead, off);
  });
  // the second ending's new words
  for (let j = 0; j < newB; j++) {
    const i = L.length + keep + j;
    const e = entryAt(ENTER_SECOND, j, SECOND_STAGGER);
    const p2 = L2.lefts[i] ?? 0;
    place(
      B[keep + j] ?? "",
      `b${j}`,
      p2 - delta,
      p2,
      L3.lefts[i] ?? 0,
      false,
      slide(e, S.swap + e.at),
    );
  }

  // --- the pill ----------------------------------------------------------------
  const pop = ease(POP.ease)(clamp01((f - (S.part + POP.at)) / POP.frames));
  const down = press
    ? ease(PRESS.down.ease)(
        clamp01((f - (S.pressAt - PRESS.down.lead)) / PRESS.down.frames),
      )
    : 0;
  const up = press
    ? ease(PRESS.up.ease)(
        clamp01((f - (S.release - PRESS.up.lead)) / PRESS.up.frames),
      )
    : 0;
  const pillScale =
    pop * (1 - (1 - PRESS.depth) * down * (1 - up)) * (1 - shrink);
  const fill = !press
    ? fillRest
    : f < S.release
      ? mixRgb(
          fillRest,
          fillPressed,
          (f - (S.pressAt + PRESS.greyFrom)) / PRESS.greyFrames,
        )
      : mixRgb(fillPressed, fillActive, (f - S.release) / PRESS.blackFrames);

  const pw = PILL.w * u;
  const ph = PILL.h * u;
  const top = BASELINE * u + (cy - (REF_H * u) / 2) - M.baseline * size;

  return (
    <AbsoluteFill>
      {page}
      <AbsoluteFill
        style={{
          transform: `scale(${lineScale * fit})`,
          transformOrigin: `${cx}px ${cy}px`,
        }}
      >
        {placed.map((p) => (
          <div
            key={p.key}
            style={{
              position: "absolute",
              left: 0,
              top,
              transform: `translateX(${cx + p.x}px)`,
              fontFamily: face,
              fontWeight,
              fontSize: size,
              lineHeight: 1,
              letterSpacing: `${TYPE.tracking}em`,
              whiteSpace: "pre",
              color: ink,
              textRendering: "geometricPrecision",
            }}
          >
            {p.text}
          </div>
        ))}
        {pillScale > 0.001 ? (
          <div
            style={{
              position: "absolute",
              left: cx + L3.pill - pw / 2,
              top: cy - ph / 2,
              width: pw,
              height: ph,
              borderRadius: ph / 2,
              background: fill,
              transform: `scale(${pillScale})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: ph * GLYPH.size,
                height: ph * GLYPH.size,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {icon ?? <ShareGlyph path={iconPath} color={glyphColor} />}
            </div>
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

export default ShareSwap;
