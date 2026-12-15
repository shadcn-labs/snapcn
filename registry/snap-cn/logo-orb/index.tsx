"use client";

/**
 * LogoOrb — a logo lockup reveal.
 *
 * What the viewer sees: on a white page a small mark pops in, overshooting to
 * nearly twice its size. The built-in mark is a glossy orb: as it pops, its two
 * specular strokes twist; then the sphere spins a full turn (the highlight
 * slides off the right edge and comes back round from the left) while the orb
 * shrinks and slides left, and the name lands word by word beside it into a
 * centred lockup that holds.
 *
 * What was measured (1280x720 30fps film, every frame): the orb is a black
 * disc, radius 0 -> 71.12 px in 12 frames on a hard ease-out, held, then 71.12
 * -> 38.40 on an ease-in-out from frame 14.2. The slide is three keyframes
 * (13, 33, 55) recovered to 0.01 px RMS. The highlight is two identical
 * capsule decals on a sphere in orthographic projection: a -19 deg twist about
 * the view axis (keys 0, 17, 32) and a 360 deg turn about an in-plane axis
 * leaning 25.4 deg from vertical (keys 19, 32, 69). Words cut in, whole, on the
 * slide's middle key and every 4 frames after it, riding with the mark.
 */

import { loadFont } from "@remotion/google-fonts/Geist";
import type { ReactNode } from "react";
import { useLayoutEffect, useRef, useState } from "react";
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
  resolveFont,
  type SnapCnTheme,
  useSnapCnTheme,
} from "@/lib/snap-cn-ui";
import {
  type AeSegment,
  type Bezier,
  CENTRE_DY,
  DEFAULT_TIMING,
  EYE_HALF,
  EYE_RADIUS,
  EYES,
  FIRST_WORD,
  GROW,
  INK,
  MARK_SIZE,
  PAGE,
  POP_SCALE,
  SHRINK,
  SLIDE,
  SLIDE_AT,
  SLIDE_FRAMES,
  SPIN,
  SPIN_AXIS,
  SPIN_FROM,
  SPIN_TO,
  START_DX,
  TWIST,
  TWIST_SPLIT,
  TYPE,
} from "./data";

const { fontFamily: GEIST, waitUntilDone: geistReady } = loadFont("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

const REF_W = 1280;
const REF_H = 720;
/** The lockup may fill this much of the frame's width before it scales down. */
const MAX_WIDTH = 0.9;

export interface LogoOrbProps {
  /** The name; each whitespace-separated word lands in turn. */
  name?: string;
  /** `"orb"` (built-in glossy sphere), `"logo"` (the snapcn mark), an image URL, or any node. */
  mark?: ReactNode;
  /** An image URL for the mark (customizer); wins over a string `mark`. */
  markSrc?: string;
  /** Colour of the orb or the snapcn mark. */
  markColor?: string;
  /** The orb's specular strokes (orb only). */
  highlight?: boolean;
  highlightColor?: string;
  /** Settled mark diameter, px at 720p. */
  markSize?: number;
  /** Peak pop size over the settled size. */
  popScale?: number;
  /** Word reveal: `"cut"` as filmed, or a short fade. */
  reveal?: "cut" | "fade";
  /** Frames before anything happens. */
  delay?: number;
  /** Frames the pop takes to reach full size. */
  popFrames?: number;
  /** Frame the slide (and shrink) starts. */
  slideAt?: number;
  /** Frames the slide takes. */
  slideFrames?: number;
  /** Frames the orb's spin takes. */
  spinFrames?: number;
  /** Frames between words. */
  wordDelay?: number;
  /** Frames held on the lockup at the end (sets the scene length via `logoOrbDuration`). */
  holdFrames?: number;
  /** Playback rate. */
  speed?: number;
  /** Page and ink. Light mode defaults to the filmed white page and black ink. */
  background?: string;
  color?: string;
  fontFamily?: string;
  fontWeight?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

// --- curves --------------------------------------------------------------------

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const bez = (b: Bezier, p: number) =>
  Easing.bezier(b[0], b[1], b[2], b[3])(clamp01(p));

/** One After Effects segment at time t (holds its ends). */
export const aeSegment = (s: AeSegment, t: number) => {
  if (t <= s.from) return s.a;
  if (t >= s.to) return s.b;
  const D = s.to - s.from;
  const x1 = s.from + s.ia * D;
  const x2 = s.to - s.ib * D;
  const y1 = s.a + s.va * s.ia * D;
  const y2 = s.b - s.vb * s.ib * D;
  const bx = (u: number) =>
    (1 - u) ** 3 * s.from +
    3 * (1 - u) ** 2 * u * x1 +
    3 * (1 - u) * u * u * x2 +
    u ** 3 * s.to;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (bx(m) < t) lo = m;
    else hi = m;
  }
  const u = (lo + hi) / 2;
  return (
    (1 - u) ** 3 * s.a +
    3 * (1 - u) ** 2 * u * y1 +
    3 * (1 - u) * u * u * y2 +
    u ** 3 * s.b
  );
};

/** A chain of segments: the later one takes over from its own first key. */
export const keyed = (segs: readonly AeSegment[], t: number) => {
  let seg: AeSegment | undefined;
  for (const s of segs) if (!seg || t >= s.from) seg = s;
  return seg ? aeSegment(seg, t) : 0;
};

type Timing = typeof DEFAULT_TIMING;

/** The film's clock for each group of moves, at scene time `t` (frames, after speed). */
export const clocks = (t: number, tm: Timing) => {
  const r = t - tm.delay;
  const k = tm.slideFrames / SLIDE_FRAMES;
  const spinFrom = tm.slideAt + (SPIN_FROM - SLIDE_AT) * k;
  const spinLen = SPIN_TO - SPIN_FROM;
  return {
    pop: (r * 12) / tm.popFrames,
    slide: SLIDE_AT + (r - tm.slideAt) / k,
    spin: SPIN_FROM + ((r - spinFrom) * spinLen) / tm.spinFrames,
    /** Frame (scene clock, before delay) each word lands. */
    word: (i: number) =>
      tm.slideAt + (FIRST_WORD - SLIDE_AT) * k + i * tm.wordDelay,
    r,
  };
};

/** Mark radius over the settled radius, at the film's clocks. */
export const markScale = (pop: number, slide: number, peak = POP_SCALE) => {
  if (slide >= SHRINK.from)
    return (
      peak +
      (1 - peak) * bez(SHRINK.ease, (slide - SHRINK.from) / SHRINK.frames)
    );
  return peak * bez(GROW.ease, (pop - GROW.from) / GROW.frames);
};

/** Slide progress 0 (popped position) .. 1 (settled lockup). */
export const slideProgress = (slide: number) => keyed(SLIDE, slide);

// --- the orb ---------------------------------------------------------------------

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Rodrigues rotation of v about unit axis k by `ang` rad. */
const rotate = (v: V3, k: V3, ang: number): V3 => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const kv = cross(k, v);
  const d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [
    v[0] * c + kv[0] * s + k[0] * d,
    v[1] * c + kv[1] * s + k[1] * d,
    v[2] * c + kv[2] * s + k[2] * d,
  ];
};

/**
 * One capsule decal's outline, rotated (spin about the leaning axis, then the
 * twist about the view axis) and projected onto the unit disc. Points that have
 * gone behind the limb are pushed out onto it, so the decal wraps the edge.
 */
export const eyeOutline = (
  eye: { x: number; y: number; angle: number },
  spinDeg: number,
  twistDeg: number,
  n = 24,
): [number, number][] => {
  const c: V3 = [
    eye.x,
    eye.y,
    Math.sqrt(Math.max(0, 1 - eye.x ** 2 - eye.y ** 2)),
  ];
  const e1 = norm(cross([0, -1, 0], c));
  const e2 = cross(c, e1);
  const axis: V3 = [Math.sin(SPIN_AXIS), Math.cos(SPIN_AXIS), 0];
  const ca = Math.cos(eye.angle);
  const sa = Math.sin(eye.angle);
  const out: [number, number][] = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= n; i++) {
      const th = -Math.PI / 2 + (Math.PI * i) / n + side * Math.PI;
      const up = (side ? -EYE_HALF : EYE_HALF) + EYE_RADIUS * Math.cos(th);
      const vp = EYE_RADIUS * Math.sin(th);
      const u = ca * up - sa * vp;
      const v = sa * up + ca * vp;
      const w: V3 = [
        u * e1[0] + v * e2[0],
        u * e1[1] + v * e2[1],
        u * e1[2] + v * e2[2],
      ];
      const ang = Math.hypot(w[0], w[1], w[2]);
      const s = ang > 1e-9 ? Math.sin(ang) / ang : 1;
      let p: V3 = [
        Math.cos(ang) * c[0] + s * w[0],
        Math.cos(ang) * c[1] + s * w[1],
        Math.cos(ang) * c[2] + s * w[2],
      ];
      p = rotate(p, axis, (spinDeg * Math.PI) / 180);
      p = rotate(p, [0, 0, 1], (twistDeg * Math.PI) / 180);
      if (p[2] < 0) {
        const l = Math.hypot(p[0], p[1]) || 1;
        out.push([p[0] / l, p[1] / l]);
      } else out.push([p[0], p[1]]);
    }
  }
  return out;
};

/** The snapcn mark — a lens body and its shutter wedge. */
function SnapcnMark({ fill }: { fill: string }) {
  return (
    <svg
      viewBox="0 0 464 409"
      aria-hidden
      style={{ display: "block", width: "100%", height: "100%" }}
    >
      <g transform="translate(0,409) scale(0.1,-0.1)" fill={fill}>
        <path d="M589 3805 c-167 -41 -305 -149 -380 -297 -60 -120 -59 -84 -59 -1239 0 -1004 1 -1059 19 -1112 48 -147 148 -226 331 -262 100 -20 127 -33 186 -87 53 -49 74 -109 74 -212 1 -121 42 -196 133 -244 l52 -27 980 -3 c883 -3 986 -1 1042 13 75 21 133 67 171 139 l27 51 3 315 c2 173 2 342 0 374 l-3 60 -31 -50 c-36 -59 -101 -115 -170 -146 l-49 -23 -810 -3 c-591 -2 -825 0 -865 8 -128 28 -258 121 -325 234 -65 110 -66 128 -63 826 l3 625 24 58 c44 111 147 210 270 259 l56 23 830 3 c809 2 831 2 895 -18 80 -25 149 -74 198 -142 l37 -52 3 334 c3 367 -3 418 -56 494 -30 44 -98 91 -152 106 -22 6 -457 10 -1175 9 -923 -1 -1151 -3 -1196 -14z M3800 2983 c-327 -196 -598 -361 -602 -367 -4 -6 -7 -254 -5 -550 l2 -540 145 -91 c80 -50 208 -130 285 -177 77 -47 283 -174 457 -282 174 -108 326 -196 337 -196 11 0 27 7 35 16 14 14 16 141 16 1254 0 781 -4 1248 -10 1264 -7 20 -16 26 -37 26 -18 -1 -232 -123 -623 -357z" />
      </g>
    </svg>
  );
}

// --- the scene -------------------------------------------------------------------

export function LogoOrb({
  name = "snapcn",
  mark = "logo",
  markSrc,
  markColor = "#1d6bff",
  highlight = true,
  highlightColor = "#ffffff",
  markSize = MARK_SIZE,
  popScale = POP_SCALE,
  reveal = "cut",
  delay = DEFAULT_TIMING.delay,
  popFrames = DEFAULT_TIMING.popFrames,
  slideAt = DEFAULT_TIMING.slideAt,
  slideFrames = DEFAULT_TIMING.slideFrames,
  spinFrames = DEFAULT_TIMING.spinFrames,
  wordDelay = DEFAULT_TIMING.wordDelay,
  holdFrames = DEFAULT_TIMING.holdFrames,
  speed = 1,
  background,
  color,
  fontFamily = "Default",
  fontWeight = TYPE.weight,
  theme,
  mode = "light",
}: LogoOrbProps) {
  const frame = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const page = background ?? (mode === "dark" ? t.background : PAGE);
  const ink = color ?? (mode === "dark" ? t.foreground : INK);
  const face = resolveFont(fontFamily) ?? GEIST;
  const words = name.trim().split(/\s+/).filter(Boolean);

  // Measure the name once per copy/face; the lockup is centred on it.
  const textRef = useRef<SVGTextElement>(null);
  const [textW, setTextW] = useState<number | null>(null);
  const [handle] = useState(() => delayRender("logo-orb: measure name"));
  const u0 = Math.min(W / REF_W, H / REF_H);
  const fontPx = TYPE.size * (markSize / MARK_SIZE) * u0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when copy or face changes
  useLayoutEffect(() => {
    let live = true;
    Promise.all([geistReady(), document.fonts.ready]).then(() => {
      if (!live) return;
      setTextW(textRef.current?.getComputedTextLength() ?? 0);
      continueRender(handle);
    });
    return () => {
      live = false;
    };
  }, [name, face, fontWeight, fontPx, handle]);

  const tm: Timing = {
    delay,
    popFrames,
    slideAt,
    slideFrames,
    spinFrames,
    wordDelay,
    holdFrames,
    words: words.length,
  };
  const tt = frame * speed;
  const ck = clocks(tt, tm);

  // Layout, ref px scaled by u; shrinks to fit a long name.
  const m0 = markSize * u0;
  const gap0 = TYPE.gap * (markSize / MARK_SIZE) * u0;
  const row0 = m0 + gap0 + (textW ?? 0);
  const fit = Math.min(1, (MAX_WIDTH * W) / Math.max(1, row0));
  const m = m0 * fit;
  const gap = gap0 * fit;
  const tw = (textW ?? 0) * fit;
  const cy = H / 2 + CENTRE_DY * u0;
  const settledX = W / 2 - (m + gap + tw) / 2 + m / 2;
  const startX = W / 2 + START_DX * u0;
  const cx = startX + (settledX - startX) * slideProgress(ck.slide);
  const R = (m / 2) * markScale(ck.pop, ck.slide, popScale);

  const isOrb = mark === "orb" && !markSrc;
  const twist =
    ck.slide >= TWIST_SPLIT ? keyed(TWIST, ck.slide) : keyed(TWIST, ck.pop);
  const spin = keyed(SPIN, ck.spin);

  const wordOpacity = (i: number) => {
    const at = ck.word(i);
    const r = ck.r;
    if (reveal === "fade") return clamp01((r - at + 1) / 6);
    return r >= at - 1e-6 ? 1 : 0;
  };

  let other: ReactNode = null;
  if (!isOrb && R > 0) {
    const node =
      markSrc ||
      (typeof mark === "string" && mark !== "logo" && mark !== "orb") ? (
        <Img
          src={markSrc || (mark as string)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            maxWidth: "none",
          }}
        />
      ) : mark === "logo" || mark === "orb" ? (
        <SnapcnMark fill={markColor} />
      ) : (
        mark
      );
    other = (
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: m,
          height: m,
          transformOrigin: "50% 50%",
          transform: `translate(${cx - m / 2}px, ${cy - m / 2}px) scale(${(2 * R) / m})`,
        }}
      >
        {node}
      </div>
    );
  }

  const path = (pts: [number, number][]) =>
    `M${pts.map(([x, y]) => `${(cx + R * x).toFixed(3)} ${(cy + R * y).toFixed(3)}`).join("L")}Z`;

  return (
    <AbsoluteFill style={{ background: page }}>
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: "absolute", inset: 0 }}
        aria-hidden
      >
        {isOrb && R > 0 ? (
          <g>
            <defs>
              <clipPath id="logo-orb-disc">
                <circle cx={cx} cy={cy} r={R} />
              </clipPath>
            </defs>
            <circle cx={cx} cy={cy} r={R} fill={markColor} />
            {highlight ? (
              <g clipPath="url(#logo-orb-disc)" fill={highlightColor}>
                {EYES.map((e) => (
                  <path key={e.x} d={path(eyeOutline(e, spin, twist))} />
                ))}
              </g>
            ) : null}
          </g>
        ) : null}
        <text
          ref={textRef}
          x={cx + m / 2 + gap}
          y={cy + TYPE.baseline * u0 * fit * (markSize / MARK_SIZE)}
          fill={ink}
          style={{
            fontFamily: face,
            fontWeight,
            fontSize: fontPx * (textW === null ? 1 : fit),
            letterSpacing: `${TYPE.tracking}em`,
            textRendering: "geometricPrecision",
            whiteSpace: "pre",
          }}
        >
          {words.map((w, i) => (
            <tspan
              key={`${i}-${w}`}
              fillOpacity={textW === null ? 0 : wordOpacity(i)}
            >
              {i ? ` ${w}` : w}
            </tspan>
          ))}
        </text>
      </svg>
      {other}
    </AbsoluteFill>
  );
}

export default LogoOrb;
