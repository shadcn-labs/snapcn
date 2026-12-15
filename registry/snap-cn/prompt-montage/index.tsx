"use client";

import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";
import type { CSSProperties } from "react";
import {
  AbsoluteFill,
  Easing,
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
  withAlpha,
} from "@/lib/snap-cn-ui";
import {
  ARCH,
  ARCH_SLOTS,
  type Bez,
  BOWL,
  BOWL_SLOTS,
  CODE_BOX,
  COUNT,
  DEFAULT_SHOTS,
  HIST,
  LABEL_IN,
  LABEL_SPOTS,
  type Leg,
  type MontageCard,
  type MontageShot,
  type Motion,
  NUMERAL,
  PAPER,
  PILL,
  REST_FRAME,
  type Slot,
  SURFACE,
  TYPE_AT,
  TYPE_EVERY,
  type Zoom,
} from "./data";

const { fontFamily: GEIST } = loadGeist("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});
const { fontFamily: GEIST_MONO } = loadGeistMono("normal", {
  weights: ["400"],
  subsets: ["latin"],
});

/** Every length below is px on this stage; the scene scales it to its own width. */
const STAGE_W = 1280;
const STAGE_H = 720;

export interface PromptMontageProps {
  /** The shots, cut hard one into the next. */
  shots?: MontageShot[];
  /** Frames per shot, where a shot does not set its own. */
  shotDuration?: number;
  /** Type the prompts in. Off, each prompt is already written. */
  typing?: boolean;
  /** Frames per typed character. */
  typeSpeed?: number;
  /** The faint code behind the cards. */
  showCode?: boolean;
  /** Overall pace: 2 plays the motion twice as fast. */
  speed?: number;
  /** Backdrop wash, top to bottom. Defaults to the recording's, or the theme's in dark mode. */
  backdrop?: string[];
  fontFamily?: string;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

// --- Math -------------------------------------------------------------------

const curves = new Map<string, (x: number) => number>();
/** A CSS cubic-bezier as a 0..1 → 0..1 curve, held flat outside 0..1. */
const ease = (b: Bez) => {
  const key = b.join();
  let f = curves.get(key);
  if (!f) {
    f = Easing.bezier(b[0], b[1], b[2], b[3]);
    curves.set(key, f);
  }
  const g = f;
  return (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : g(x));
};

const legAt = (leg: Leg | undefined, t: number) =>
  leg ? leg.distance * ease(leg.ease)((t - leg.at) / leg.frames) : 0;

/**
 * How far the field has travelled at shot-frame `t`, zero at `REST_FRAME`.
 * The exit leg is anchored to the shot's end, so it survives a longer shot.
 */
export const progress = (m: Motion, t: number, duration: number) => {
  const exit = m.exit ? { ...m.exit, at: duration - 1 - m.exit.at } : undefined;
  const at = (x: number) => legAt(m.enter, x) + m.drift * x + legAt(exit, x);
  return at(t) - at(REST_FRAME);
};

/** Σ c[j] · l^j. */
const poly = (c: readonly number[], l: number) => {
  let s = 0;
  for (let j = c.length - 1; j >= 0; j--) s = s * l + (c[j] ?? 0);
  return s;
};

/** Its slope, d/dl. */
const slope = (c: readonly number[], l: number) => {
  let s = 0;
  for (let j = c.length - 1; j >= 1; j--) s = s * l + j * (c[j] ?? 0);
  return s;
};

/**
 * A slot's top-left at `l = L / 500`: the fitted curve inside the stretch the
 * recording showed, a straight line on along its tangent outside it.
 */
export const slotAt = (slot: Slot, l: number): [number, number] => {
  const k = Math.min(slot.hi, Math.max(slot.lo, l));
  return [
    poly(slot.x, k) + slope(slot.x, k) * (l - k),
    poly(slot.y, k) + slope(slot.y, k) * (l - k),
  ];
};

const shotLength = (shot: MontageShot, i: number, fallback?: number) =>
  Math.max(
    20,
    Math.round(
      shot.duration ?? fallback ?? DEFAULT_SHOTS[i % 2]?.duration ?? 50,
    ),
  );

/** The whole montage's length in frames, for `durationInFrames`. */
export const promptMontageDuration = (props: PromptMontageProps = {}) =>
  Math.ceil(
    (props.shots ?? DEFAULT_SHOTS).reduce(
      (s, shot, i) => s + shotLength(shot, i, props.shotDuration),
      0,
    ) / Math.max(0.05, props.speed ?? 1),
  );

/** How many characters of the prompt show at shot-frame `t`. */
export const typedCount = (
  prompt: string,
  typed: number,
  t: number,
  every: number,
) => {
  const n = Array.from(prompt).length;
  const from = Math.min(n, Math.max(0, typed));
  return Math.min(
    n,
    from + Math.max(0, Math.floor((t - TYPE_AT) / Math.max(0.1, every)) + 1),
  );
};

/** A count on its rounding step: `[650, 890]` by 10 shows 650, 660 … 890. */
export const countAt = (
  value: number | [number, number],
  p: number,
  step = 1,
) => {
  const [a, b] = typeof value === "number" ? [value, value] : value;
  return Math.round((a + (b - a) * p) / step) * step;
};

// --- Cards ------------------------------------------------------------------

/** The size each kind was measured at, px on the 1280x720 stage. */
export const CARD_SIZE = {
  progress: [309.2, 200.6],
  bars: [260.05, 129.23],
  lines: [408.27, 228.84],
  ticks: [190.17, 164.57],
  histogram: [323.1, 249.55],
  caption: [251.4, 275.3],
  code: [91.15, 146.7],
} as const;

const sizeOf = (c: MontageCard, slot: Slot): [number, number] => {
  if (c.size) return c.size;
  if (c.kind === "image") return [slot.w, slot.h];
  const s = CARD_SIZE[c.kind === "metric" ? (c.chart ?? "progress") : c.kind];
  return [s[0], s[1]];
};

const mono = (
  size: number,
  color: string,
  extra?: CSSProperties,
): CSSProperties => ({
  fontFamily: GEIST_MONO,
  fontSize: size,
  color,
  letterSpacing: "0.06em",
  whiteSpace: "pre",
  lineHeight: 1,
  textRendering: "geometricPrecision",
  ...extra,
});

/** Place a line of type by its cap top (Geist's caps sit 0.15em under the line box). */
const at = (left: number, top: number, size: number): CSSProperties => ({
  position: "absolute",
  left,
  top: top - size * 0.15,
  lineHeight: 1,
  whiteSpace: "pre",
});

interface Ctx {
  /** Frames into the shot. */
  t: number;
  accent: string;
  face: string;
  w: number;
  h: number;
}

const Legend: React.FC<{
  items: string[];
  dots: string[];
  ink: string;
  size: number;
  right: number;
  top: number;
  gap: number;
}> = ({ items, dots, ink, size, right, top, gap }) => (
  <div
    style={{
      position: "absolute",
      right,
      top: top - size * 0.15,
      display: "flex",
      gap,
    }}
  >
    {items.map((item, i) => (
      <div
        key={item}
        style={{ display: "flex", alignItems: "center", gap: size * 0.75 }}
      >
        <div
          style={{
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: "50%",
            background: dots[i % dots.length],
          }}
        />
        <span style={mono(size, ink)}>{item}</span>
      </div>
    ))}
  </div>
);

/** The histogram's bell at `d` bins from its peak. */
const bell = (d: number) => {
  const [a, sc, nu] = HIST.bell;
  return a * (1 + (d / sc) ** 2 / nu) ** (-(nu + 1) / 2);
};

const grow = ease([0.25, 0.6, 0.3, 1]);

const Metric: React.FC<{
  c: Extract<MontageCard, { kind: "metric" }>;
  x: Ctx;
}> = ({ c, x }) => {
  const { t, w, h, face } = x;
  const chart = c.chart ?? "progress";
  const accent = c.accent ?? x.accent;
  const ink =
    c.ink ?? (chart === "progress" || chart === "bars" ? "#0c1322" : "#ffffff");
  const p = c.still ? 1 : ease(COUNT.ease)((t - COUNT.at) / COUNT.frames);
  const value =
    c.value === undefined
      ? undefined
      : `${c.prefix ?? ""}${countAt(c.value, p, c.step).toLocaleString("en-US")}${c.suffix ?? ""}`;
  const g = (i: number, of: number) =>
    c.still ? 1 : grow((t - 2 - i * of) / 16);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: c.surface ?? (SURFACE[chart] ?? []).join(", "),
        overflow: "hidden",
      }}
    >
      {chart === "histogram" ? (
        <>
          <div
            style={{
              ...at(20, 30, 30.5),
              fontFamily: face,
              fontSize: 30.5,
              color: accent,
              letterSpacing: "-0.01em",
            }}
          >
            {c.title}
          </div>
          <div
            style={{
              ...at(20, 67.5, 9.6),
              fontFamily: face,
              fontSize: 9.6,
              color: "#8e8d93",
            }}
          >
            {c.subtitle}
          </div>
          {c.legend ? (
            <Legend
              items={c.legend}
              dots={["#e6e6ea", accent]}
              ink="#b4b3b8"
              size={7.4}
              right={19}
              top={30.2}
              gap={10}
            />
          ) : null}
          <svg
            width={w}
            height={h}
            style={{ position: "absolute", inset: 0 }}
            aria-hidden
          >
            {Array.from({ length: HIST.bins }, (_, i) => {
              const [from, to] = Array.isArray(c.peak)
                ? c.peak
                : [undefined, c.peak ?? 14];
              const run = from === undefined ? HIST.grow : HIST.shift;
              const e = c.still
                ? 1
                : ease(run.ease)((t - run.at - run.stagger * i) / run.frames);
              const start = from === undefined ? 0 : bell(i - from);
              const hh = start + (bell(i - to) - start) * e;
              const hit = i >= Math.round(HIST.bins * (1 - (c.split ?? 0)));
              return (
                <rect
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed bins
                  key={i}
                  x={HIST.x + i * HIST.pitch}
                  y={HIST.base - hh}
                  width={HIST.width}
                  height={hh}
                  fill={hit ? HIST.hit : HIST.miss}
                />
              );
            })}
          </svg>
          {(c.axis ?? []).map((a, i, all) => (
            <div
              key={a}
              style={{
                ...at(20 + (i / Math.max(1, all.length - 1)) * 283.5, 223.5, 7),
                ...mono(7, "#8e8d93"),
                transform: `translateX(${i === all.length - 1 ? -100 : i === 0 ? 0 : -50}%)`,
              }}
            >
              {a}
            </div>
          ))}
        </>
      ) : null}
      {chart === "progress" ? (
        <>
          <div
            style={{
              ...at(18.5, 20.5, 9.4),
              ...mono(9.4, withAlpha(ink, 0.8)),
            }}
          >
            {c.eyebrow}
          </div>
          <div
            style={{
              ...at(18.5, 65, 60),
              fontFamily: face,
              fontSize: 60,
              color: ink,
              letterSpacing: "-0.02em",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {value}
          </div>
          {(
            [
              [18.5, 103, 0.9],
              [124.5, 34, 0.62],
              [161.5, 78.5, 0.42],
            ] as const
          ).map(([left, ww, a]) => (
            <div
              key={left}
              style={{
                position: "absolute",
                left,
                top: 138,
                width: ww,
                height: 19,
                borderRadius: 2.5,
                background: withAlpha("#ffffff", a),
              }}
            />
          ))}
          <div
            style={{
              ...at(18.5, 173.5, 8),
              ...mono(8, withAlpha("#ffffff", 0.75)),
            }}
          >
            {c.footer}
          </div>
        </>
      ) : null}
      {chart === "ticks" ? (
        <>
          <div
            style={{
              ...at(20, 20.9, 6.6),
              ...mono(6.6, "#d4e4fb", { letterSpacing: "0.1em" }),
            }}
          >
            {c.eyebrow}
          </div>
          <div
            style={{
              ...at(20.5, 66.6, 32.4),
              fontFamily: face,
              fontSize: 32.4,
              color: ink,
              letterSpacing: "-0.02em",
            }}
          >
            {value}
          </div>
          {Array.from({ length: 25 }, (_, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed ticks
              key={i}
              style={{
                position: "absolute",
                left: 18 + i * 6.45,
                top: 111,
                width: 4.4,
                height: 13.5,
                borderRadius: 1,
                background:
                  i < 8
                    ? withAlpha("#8cc2ff", 0.9)
                    : withAlpha("#ffffff", 0.88),
              }}
            />
          ))}
          <div style={{ ...at(19.5, 137.2, 6.8), ...mono(6.8, "#c9dcf7") }}>
            {c.footer}
          </div>
        </>
      ) : null}
      {chart === "bars" ? (
        <>
          <div
            style={{
              ...at(10.6, 15.2, 16),
              fontFamily: face,
              fontSize: 16,
              color: ink,
            }}
          >
            {c.title}
          </div>
          <div
            style={{
              ...at(10.6, 35, 4.2),
              fontFamily: face,
              fontSize: 4.2,
              color: withAlpha(ink, 0.7),
            }}
          >
            {c.subtitle}
          </div>
          {c.legend ? (
            <Legend
              items={c.legend}
              dots={[accent, "#ffffff", "#37d39a"]}
              ink={withAlpha("#ffffff", 0.7)}
              size={4.4}
              right={10}
              top={19.5}
              gap={6}
            />
          ) : null}
          {[0.24, 0.32, 0.36, 0.38, 0.4, 0.44, 0.5, 0.55, 0.6, 0.66].map(
            (b, i) => {
              const hh = 129 * b * g(i, 1.2);
              return (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed bars
                  key={i}
                  style={{
                    position: "absolute",
                    left: 14.2 + i * 25,
                    top: 121.5 - hh,
                    width: 15.5,
                    height: hh,
                    borderRadius: 2,
                    background: withAlpha("#ffffff", i < 2 ? 0.95 : 0.3),
                  }}
                />
              );
            },
          )}
        </>
      ) : null}
      {chart === "lines" ? (
        <>
          <svg
            width={w}
            height={h}
            style={{ position: "absolute", inset: 0 }}
            aria-hidden
          >
            <polygon
              points={`0,${h * 0.66} ${w},${h * 0.5} ${w},${h * 0.7} 0,${h * 0.8}`}
              fill={withAlpha("#ffffff", 0.1)}
            />
            <polygon
              points={`0,${h * 0.7} ${w},${h * 0.54} ${w},${h * 0.64} 0,${h * 0.76}`}
              fill={withAlpha("#ffffff", 0.1)}
            />
            <line
              x1={0}
              y1={168}
              x2={w}
              y2={129}
              stroke="#ffffff"
              strokeWidth={1.3}
              strokeDasharray="4 3"
            />
            <line
              x1={0}
              y1={170}
              x2={w}
              y2={139.7}
              stroke="#ffffff"
              strokeWidth={1.3}
            />
          </svg>
          <div
            style={{
              ...at(19.5, 27.3, 23.5),
              fontFamily: face,
              fontSize: 23.5,
              color: ink,
            }}
          >
            {c.title}
          </div>
          <div
            style={{
              ...at(19.5, 59.4, 9),
              fontFamily: face,
              fontSize: 9,
              color: withAlpha(ink, 0.72),
            }}
          >
            {c.subtitle}
          </div>
          {c.legend ? (
            <Legend
              items={c.legend}
              dots={["#ffffff", "#c8c9d6", "#16223e"]}
              ink={withAlpha("#ffffff", 0.75)}
              size={6.4}
              right={12}
              top={32.7}
              gap={11}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
};

/** The caption card's own drawing when it has no image: a ridge line with two dimension marks. */
const Sketch: React.FC<{
  w: number;
  h: number;
  ink: string;
  marks?: [string, string];
}> = ({ w, h, ink, marks }) => (
  <svg
    width={w}
    height={h}
    style={{ position: "absolute", inset: 0 }}
    aria-hidden
  >
    <g fill="none" stroke={ink} strokeWidth={0.9} strokeLinejoin="round">
      <path
        d={`M ${w * 0.06} ${h * 0.84} L ${w * 0.24} ${h * 0.5} L ${w * 0.34} ${h * 0.62} L ${w * 0.5} ${h * 0.26} L ${w * 0.62} ${h * 0.46} L ${w * 0.72} ${h * 0.38} L ${w * 0.86} ${h * 0.84} Z`}
      />
      <path
        d={`M ${w * 0.5} ${h * 0.26} L ${w * 0.46} ${h * 0.44} L ${w * 0.55} ${h * 0.58} M ${w * 0.24} ${h * 0.5} L ${w * 0.27} ${h * 0.6}`}
      />
      <path
        d={`M ${w * 0.93} ${h * 0.26} V ${h * 0.84} M ${w * 0.91} ${h * 0.26} H ${w * 0.95} M ${w * 0.91} ${h * 0.84} H ${w * 0.95}`}
      />
      <path
        d={`M ${w * 0.06} ${h * 0.93} H ${w * 0.86} M ${w * 0.06} ${h * 0.91} V ${h * 0.95} M ${w * 0.86} ${h * 0.91} V ${h * 0.95}`}
      />
    </g>
    {marks ? (
      <g fill={ink} style={{ fontFamily: GEIST_MONO, fontSize: 6 }}>
        <text x={w * 0.9} y={h * 0.57} textAnchor="end">
          {marks[0]}
        </text>
        <text x={w * 0.46} y={h * 0.99} textAnchor="middle">
          {marks[1]}
        </text>
      </g>
    ) : null}
  </svg>
);

const Caption: React.FC<{
  c: Extract<MontageCard, { kind: "caption" }>;
  x: Ctx;
}> = ({ c, x }) => {
  const color = c.color ?? x.accent;
  const tint = c.tint ?? mixOklch(color, "#ffffff", 0.74);
  // The band is 0.322 of the card in the recording; the label's middle sits 18px up.
  const band = x.h * 0.322;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: tint,
        overflow: "hidden",
      }}
    >
      {c.image ? (
        <Img
          src={c.image}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: x.w,
            height: x.h - band,
            objectFit: "cover",
            maxWidth: "none",
          }}
        />
      ) : (
        <Sketch
          w={x.w}
          h={x.h - band}
          ink={mixOklch(color, "#1b2a22", 0.55)}
          marks={c.marks}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: band,
          background: color,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 17.75,
            bottom: 18.1,
            transform: "translateY(50%)",
            display: "flex",
            alignItems: "center",
            gap: 9.25,
          }}
        >
          <div
            style={{
              width: 10.5,
              height: 10.5,
              borderRadius: "50%",
              background: "#ffffff",
            }}
          />
          <span style={mono(13.5, "#ffffff", { letterSpacing: 0 })}>
            {c.label}
          </span>
        </div>
      </div>
    </div>
  );
};

const CodeBody: React.FC<{
  c: Extract<MontageCard, { kind: "code" }>;
  x: Ctx;
}> = ({ c, x }) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      background: c.color ?? mixOklch(x.accent, "#06301c", 0.3),
      overflow: "hidden",
    }}
  >
    <pre
      style={{
        margin: 0,
        position: "absolute",
        left: -1,
        top: -4.3,
        ...mono(17.7, c.ink ?? "#3ee39a", {
          lineHeight: "22.3px",
          letterSpacing: 0,
        }),
      }}
    >
      {c.code}
    </pre>
  </div>
);

const CardBody: React.FC<{ c: MontageCard; x: Ctx }> = ({ c, x }) => {
  if (c.kind === "image")
    return (
      <Img
        src={c.src}
        style={{
          position: "absolute",
          inset: 0,
          width: x.w,
          height: x.h,
          objectFit: "cover",
          objectPosition: c.focus ?? "50% 50%",
          maxWidth: "none",
        }}
      />
    );
  if (c.kind === "metric") return <Metric c={c} x={x} />;
  if (c.kind === "caption") return <Caption c={c} x={x} />;
  return <CodeBody c={c} x={x} />;
};

// --- Composer ---------------------------------------------------------------

/** The send button's glyph, drawn on the 41px disc: five bars, short-tall-short-tall-short. */
const Voice: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 41 41" aria-hidden>
    {(
      [
        [9.5, 10],
        [14.6, 22.4],
        [19.7, 12.8],
        [24.6, 22.6],
        [29.8, 10],
      ] as const
    ).map(([cx, hh]) => (
      <line
        key={cx}
        x1={cx}
        x2={cx}
        y1={20.1 - (hh - 2.1) / 2}
        y2={20.1 + (hh - 2.1) / 2}
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
      />
    ))}
  </svg>
);

/** The mic: a 9x15.5 capsule in a cradle on a short stem, 26px box. */
const Mic: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden>
    <rect x={8.5} y={0} width={9} height={15.5} rx={4.5} fill={color} />
    <path
      d="M5 8v2a8 8 0 0 0 16 0V8M13 18v6.5"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
    />
  </svg>
);

/** The composer: a white pill with a plus, the prompt, a mic and the voice button. */
const Pill: React.FC<{
  text: string;
  width: number;
  face: string;
  t: SnapCnTheme;
  dark: boolean;
}> = ({ text, width, face, t, dark }) => {
  const H = PILL.height;
  const ink = dark ? t.foreground : PILL.ink;
  return (
    <div
      style={{
        position: "absolute",
        left: -width / 2,
        top: -H / 2,
        width,
        height: H,
        borderRadius: H / 2,
        background: dark ? t.card : PILL.fill,
        boxShadow: dark ? `0 0 0 1px ${t.border}` : PILL.shadow,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: PILL.plusX - PILL.plus / 2,
          top: (H - PILL.plus) / 2,
          width: PILL.plus,
          height: PILL.plus,
          borderRadius: "50%",
          boxShadow: `inset 0 0 0 1px ${dark ? t.border : PILL.ring}`,
        }}
      >
        <svg
          width={PILL.plus}
          height={PILL.plus}
          viewBox="0 0 34 34"
          style={{ position: "absolute", inset: 0 }}
          aria-hidden
        >
          <path
            d="M17 9.5v15M9.5 17h15"
            stroke={ink}
            strokeWidth={1.7}
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div
        style={{
          ...at(PILL.textX, PILL.capTop, PILL.textSize),
          fontFamily: face,
          fontWeight: 400,
          fontSize: PILL.textSize,
          letterSpacing: "-0.005em",
          color: ink,
          textRendering: "geometricPrecision",
          // Long prompts stop short of the mic instead of running under it.
          maxWidth: width - PILL.textX - PILL.micRight - 20,
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {text}
      </div>
      <div
        style={{
          position: "absolute",
          right: PILL.micRight - 13,
          top: (H - 26) / 2,
        }}
      >
        <Mic size={26} color={ink} />
      </div>
      <div
        style={{
          position: "absolute",
          right: PILL.sendRight,
          top: (H - PILL.send) / 2,
          width: PILL.send,
          height: PILL.send,
          borderRadius: "50%",
          background: dark ? t.foreground : PILL.sendFill,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Voice size={PILL.send} color={dark ? t.background : "#ffffff"} />
      </div>
    </div>
  );
};

// --- The scene --------------------------------------------------------------

/**
 * Prompt Montage — a prompt typed into a composer while the thing it asks for
 * streams past behind it: dashboard cards counting up, a mood board of photos.
 *
 * What you see: a white pill in the middle of a pale wash, faint code behind.
 * Each shot opens on a burst — a whole field of cards sweeps in along a curve
 * and settles into a slow drift — while the prompt finishes typing. The first
 * shot ends on a whip that throws the cards off top-right; the last pushes in.
 *
 * What was measured, off a 1280x720 30fps recording: every card in a shot rides
 * its own curved path but all at one speed (abreast to 0.3%), so one progress
 * curve `L` drives them and each slot is a polynomial in `L` (0.1–0.7px rms).
 * The first shot's card layer lands from 1.117x; the pill narrows 743.6 → 595.6
 * over 16 frames; the last shot pushes to 1.447x about the frame centre.
 */
export const PromptMontage: React.FC<PromptMontageProps> = ({
  shots = DEFAULT_SHOTS,
  shotDuration,
  typing = true,
  typeSpeed = TYPE_EVERY,
  showCode = true,
  speed = 1,
  backdrop,
  fontFamily,
  theme,
  mode,
}) => {
  const frame = useCurrentFrame() * speed;
  const { width, height } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const dark = mode === "dark";
  const face = resolveFont(fontFamily) ?? resolveFont(t.fontFamily) ?? GEIST;
  const u = width / STAGE_W;
  const stageH = height / u;
  const durations = shots.map((s, i) => shotLength(s, i, shotDuration));
  let k = 0;
  let start = 0;
  while (k < shots.length - 1 && frame >= start + (durations[k] as number)) {
    start += durations[k] as number;
    k++;
  }
  const shot = shots[k];
  if (!shot) return <AbsoluteFill />;
  const dur = durations[k] as number;
  const lt = frame - start;
  const flow = shot.flow ?? (k % 2 === 0 ? "bowl" : "arch");
  const motion = flow === "bowl" ? BOWL : ARCH;
  const slots = flow === "bowl" ? BOWL_SLOTS : ARCH_SLOTS;
  const accent = shot.accent ?? t.primary;
  const l = progress(motion, lt, dur) / 500;

  // Layer scales, all about the frame centre. `land`: the cards arrive from a
  // touch closer. `recede`: the backdrop falls away under the whip. `push`:
  // everything goes in at the end of the last shot.
  const tail = (r: { at: number; frames: number; ease: Bez }) =>
    ease(r.ease)((lt - (dur - 1 - r.at)) / r.frames);
  const land = motion.land
    ? 1 +
      (motion.land.to - 1) *
        (1 - ease(motion.land.ease)((lt - motion.land.at) / motion.land.frames))
    : 1;
  const zoom = (z: Zoom | undefined) => (z ? 1 + (z.to - 1) * tail(z) : 1);
  const codeScale = zoom(motion.recede?.code);
  const labelScale = zoom(motion.recede?.labels);
  const push = k === shots.length - 1 ? zoom(motion.push) : 1;
  const pillW =
    PILL.width +
    (k === 0
      ? (PILL.from - PILL.width) * (1 - ease(PILL.ease)(lt / PILL.frames))
      : 0);

  const paper =
    backdrop ??
    (dark
      ? [t.background, mixOklch(t.background, t.foreground, 0.04)]
      : [...PAPER]);
  const cx = STAGE_W / 2;
  const cy = stageH / 2;
  const dy = (stageH - STAGE_H) / 2;
  const cards = shot.cards ?? [];
  const labels = shot.labels ?? [];
  const shown = typing
    ? Array.from(shot.prompt)
        .slice(0, typedCount(shot.prompt, shot.typed ?? 0, lt, typeSpeed))
        .join("")
    : shot.prompt;
  const willChange = getRemotionEnvironment().isRendering
    ? undefined
    : ("transform" as const);
  const ink = dark ? t.foreground : "#111113";
  const codeInk =
    shot.codeColor ?? (dark ? withAlpha(t.foreground, 0.08) : "#e3e4e7");
  const centre = `${cx}px ${cy}px`;
  const box = CODE_BOX[flow];
  const num = NUMERAL[flow];

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${paper.join(", ")})`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: STAGE_W,
          height: stageH,
          transform: `scale(${u})`,
          transformOrigin: "0 0",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `scale(${push})`,
            transformOrigin: centre,
            willChange,
          }}
        >
          {showCode && shot.code ? (
            <pre
              style={{
                position: "absolute",
                left: box.x,
                top: box.y + dy,
                margin: 0,
                transform: `scale(${codeScale})`,
                transformOrigin: `${box.pivot[0] - box.x}px ${box.pivot[1] - box.y}px`,
                ...mono(box.size, codeInk, {
                  lineHeight: `${box.line}px`,
                  letterSpacing: 0,
                }),
              }}
            >
              {shot.code}
            </pre>
          ) : null}
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `scale(${labelScale})`,
              transformOrigin: centre,
            }}
          >
            {labels.map((lb, i) => {
              const spots = LABEL_SPOTS[flow];
              const spot = lb.at ?? spots[i % spots.length] ?? [100, 100];
              const from = lb.from ?? 0;
              if (lt < from - 1) return null;
              const e = 1 - ease(LABEL_IN.ease)((lt - from) / LABEL_IN.frames);
              const slide = lb.slide ?? 0;
              const size = lb.size ?? 12;
              const dot = lb.dot === true ? accent : lb.dot || undefined;
              // It slides out from under its own leading edge: the side it comes
              // from stays clipped until it has nearly landed.
              const hide = Math.abs(slide) * e * 0.3;
              return (
                <div
                  key={`${lb.text}-${i}`}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    transform: `translate(${spot[0] - slide * e}px, ${spot[1] + dy}px) translateY(-50%)`,
                    clipPath:
                      slide >= 0
                        ? `inset(-4px -4px -4px ${hide - 4}px)`
                        : `inset(-4px ${hide - 4}px -4px -4px)`,
                    display: "flex",
                    alignItems: "center",
                    gap: size * 0.58,
                  }}
                >
                  {dot ? (
                    <div
                      style={{
                        width: size * 0.83,
                        height: size * 0.83,
                        borderRadius: "50%",
                        background: dot,
                      }}
                    />
                  ) : null}
                  <span
                    style={
                      lb.mono === false
                        ? {
                            fontFamily: face,
                            fontSize: size,
                            lineHeight: 1,
                            color: lb.color ?? accent,
                            whiteSpace: "pre",
                          }
                        : mono(size, lb.color ?? ink, {
                            letterSpacing: "0.02em",
                          })
                    }
                  >
                    {lb.text}
                  </span>
                </div>
              );
            })}
          </div>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `scale(${land})`,
              transformOrigin: centre,
            }}
          >
            {cards.length
              ? slots.map((slot) => {
                  const c = cards[slot.seq % cards.length] as MontageCard;
                  const [w, h] = sizeOf(c, slot);
                  const [sx, sy] = slotAt(slot, l);
                  const x = sx + (slot.w - w) / 2;
                  const y = sy + (slot.h - h) / 2 + dy;
                  if (
                    x > STAGE_W + 40 ||
                    x + w < -40 ||
                    y > stageH + 40 ||
                    y + h < -40
                  )
                    return null;
                  return (
                    <div
                      key={slot.seq}
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        width: w,
                        height: h,
                        transform: `translate(${x}px, ${y}px)`,
                        willChange,
                      }}
                    >
                      <CardBody c={c} x={{ t: lt, accent, face, w, h }} />
                      {c.numeral ? (
                        <div
                          style={{
                            ...at(
                              num.x,
                              c.numeralAt === "below"
                                ? h + num.below
                                : num.above,
                              num.size,
                            ),
                            fontFamily: face,
                            fontSize: num.size,
                            color: ink,
                          }}
                        >
                          {c.numeral}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              : null}
          </div>
          <div style={{ position: "absolute", left: cx + PILL.x, top: cy }}>
            <Pill text={shown} width={pillW} face={face} t={t} dark={dark} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default PromptMontage;
