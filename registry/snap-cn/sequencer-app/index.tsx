"use client";

import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadPlexMono } from "@remotion/google-fonts/IBMPlexMono";
import {
  createContext,
  type ReactNode,
  type SVGProps,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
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
  BACKDROP,
  CAM_CLOSEUP,
  CAM_WINDOW,
  CLOSEUP_FRAMES,
  CONTENT,
  DEFAULT_AGENTS,
  DEFAULT_PATTERN,
  DEVICE,
  DIVIDER,
  LANE,
  LIGHT,
  MONO,
  NOTE,
  NOTE_GAP,
  PADS,
  PANEL,
  PLAYHEAD,
  type SequencerTrack,
  SHADOW,
  type SidebarAgent,
  SNAPCN_MARK,
  STATUS,
  WIN,
  WIN_EDGE,
  WIN_K,
  WINDOW_CLOCK,
  WINDOW_FRAMES,
} from "./data";

const { fontFamily: GEIST, waitUntilDone: geistDone } = loadGeist("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});
const { fontFamily: PLEX_MONO, waitUntilDone: monoDone } = loadPlexMono(
  "normal",
  { weights: ["500", "600", "700"], subsets: ["latin"] },
);

// --- Type between pixel rows ---------------------------------------------------

/** Device y = a * y + b in the current SVG coordinate system. */
const PixelY = createContext({ a: 1, b: 0 });

/** Carry `PixelY` through a `translate(0 ty) scale(s)`. */
const PixelFrame = ({
  s = 1,
  ty = 0,
  children,
}: {
  s?: number;
  ty?: number;
  children: ReactNode;
}) => {
  const p = useContext(PixelY);
  return (
    <PixelY.Provider value={{ a: p.a * s, b: p.b + p.a * ty }}>
      {children}
    </PixelY.Provider>
  );
};

/**
 * SVG text whose baseline can sit between pixel rows. Chrome rounds a baseline to a
 * whole device row, so text riding a slow camera climbs in whole-pixel steps; this
 * paints it on the two rows around its true baseline and adds them by the fraction
 * between (as Sky Lockup does). Horizontal positions are already sub-pixel.
 */
const SvgText = ({
  y = 0,
  style,
  children,
  ...rest
}: Omit<SVGProps<SVGTextElement>, "y"> & { y?: number }) => {
  const { a, b } = useContext(PixelY);
  const dev = a * y + b;
  const row = Math.floor(dev);
  const f = dev - row;
  return (
    <g style={{ isolation: "isolate" }}>
      {[
        { r: row, w: 1 - f },
        { r: row + 1, w: f },
      ].map(({ r, w }) =>
        w > 0.002 ? (
          <text
            key={r}
            {...rest}
            y={y + (r + 1e-3 - dev) / a}
            style={{ ...style, opacity: w, mixBlendMode: "plus-lighter" }}
          >
            {children}
          </text>
        ) : null,
      )}
    </g>
  );
};

// --- Schedule ---------------------------------------------------------------

/** Indices of the hits in a 16-step string. */
export const hits = (steps: string) =>
  Array.from(steps.slice(0, 16)).flatMap((c, i) =>
    c === "." || c === "-" || c === " " || c === "0" ? [] : [i],
  );

/** The frame hit `n` of a row happens on: one start and a cadence, or one per hit. */
export const at = (
  v: number | readonly number[] | undefined,
  n: number,
  fallback: number,
) => {
  if (!Array.isArray(v))
    return ((v as number | undefined) ?? fallback) + NOTE_GAP * n;
  const last = v[v.length - 1] ?? fallback;
  return v[n] ?? last + NOTE_GAP * (n - v.length + 1);
};

/** Swing pushes every odd 16th late: 50% is straight, 62% lands it 0.24 steps on. */
export const swingOffset = (step: number, swing: number) =>
  step % 2 === 1 ? (swing - 50) / 50 : 0;

export interface Note {
  row: number;
  step: number;
  /** Lane position, in steps (step + nudge). */
  pos: number;
  write: number;
  light: number;
}

/** Every hit of the pattern: where it sits in the lane, when it is written and lit. */
export const schedule = (pattern: SequencerTrack[], swing: number): Note[] =>
  pattern.flatMap((tr, row) =>
    hits(tr.steps).map((step, n) => ({
      row,
      step,
      pos: step + (tr.nudge?.[n] ?? swingOffset(step, swing)),
      // Rows nobody scheduled are written one after another, 6 frames apart.
      write: at(tr.writeAt, n, row * 6),
      light: at(tr.lightAt, n, row * 6 + 1),
    })),
  );

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Pad light at a frame: how far its colour has come in, and how far its bar has swelled. */
export const lightLevel = (frame: number, light: number) => {
  const grow = frame - light - LIGHT.growAt;
  return {
    color: clamp01((frame - light + 1) / LIGHT.fade),
    size: grow <= 0 ? 0 : 1 - Math.exp(-grow / LIGHT.grow),
  };
};

/** Playhead position in steps, looping the bar; it wraps half a step early, so it can sit just before step 0. */
export const playheadAt = (frame: number, fps: number, speed: number) => {
  const p = PLAYHEAD.start + (speed / fps) * frame + 0.5;
  return (((p % 16) + 16) % 16) - 0.5;
};

/** Sample a per-frame table between entries, holding both ends. */
export const sample = (table: readonly number[], f: number) => {
  const i = Math.min(table.length - 1, Math.max(0, f));
  const a = Math.floor(i);
  const b = Math.min(table.length - 1, a + 1);
  return (table[a] ?? 0) + ((table[b] ?? 0) - (table[a] ?? 0)) * (i - a);
};

// --- Palette ----------------------------------------------------------------

export interface Palette {
  panel: string;
  rim: string;
  plateLine: string;
  lane: string;
  rowLine: string;
  beatLine: string;
  eighthLine: string;
  ink: string;
  status: string;
  meterOff: string;
  divider: string;
  padLine: string;
  padFill: string;
  padBar: string;
  // app chrome
  window: string;
  sidebar: string;
  topbar: string;
  pill: string;
  hairline: string;
  text: string;
  muted: string;
  field: string;
  selected: string;
  card: string;
  cardLine: string;
  accent: string;
  accentText: string;
  shadow: string;
}

/** Everything is the theme, mixed: the panel paint is the one reference colour. */
const palette = (t: SnapCnTheme, panel: string): Palette => {
  const ink = t.foreground;
  const lane = t.card;
  return {
    panel,
    rim: mixOklch(panel, ink, 0.1),
    plateLine: mixOklch(panel, ink, 0.12),
    lane,
    rowLine: mixOklch(lane, ink, 0.08),
    beatLine: mixOklch(lane, ink, 0.07),
    eighthLine: mixOklch(lane, ink, 0.03),
    ink,
    status: mixOklch(ink, panel, 0.55),
    meterOff: mixOklch(panel, ink, 0.2),
    divider: mixOklch(panel, ink, 0.1),
    padLine: mixOklch(panel, ink, 0.14),
    padFill: mixOklch(panel, ink, 0.02),
    padBar: mixOklch(panel, ink, 0.1),
    window: t.card,
    sidebar: t.muted,
    topbar: mixOklch(t.card, t.muted, 0.45),
    pill: mixOklch(t.card, t.muted, 0.27),
    hairline: mixOklch(t.card, t.border, 0.55),
    text: t.foreground,
    muted: t.mutedForeground,
    field: mixOklch(t.muted, t.foreground, 0.035),
    selected: mixOklch(t.muted, t.foreground, 0.04),
    card: t.card,
    cardLine: mixOklch(t.card, t.border, 0.7),
    accent: t.primary,
    accentText: t.primaryForeground,
    shadow: "#000000",
  };
};

// --- Type -------------------------------------------------------------------

let ctx2d: CanvasRenderingContext2D | null = null;
/** Width of a line of text, once its face has loaded. */
const textWidth = (text: string, font: string) => {
  if (typeof document === "undefined") return text.length * 0.5;
  ctx2d ??= document.createElement("canvas").getContext("2d");
  if (!ctx2d) return text.length * 0.5;
  ctx2d.font = font;
  return ctx2d.measureText(text).width;
};

/** The longest head of `text` that fits `max` px with an ellipsis, like `text-overflow`. */
export const truncate = (
  text: string,
  max: number,
  width: (s: string) => number,
) => {
  if (width(text) <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (width(`${text.slice(0, mid).trimEnd()}…`) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
};

/** Hold the frame until both faces are in, so widths are measured on the real type. */
const useFontsReady = (faces: string[]) => {
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("sequencer-app: fonts"));
  const key = faces.join("|");
  useEffect(() => {
    let live = true;
    Promise.all([geistDone(), monoDone()])
      .catch(() => undefined)
      .then(() =>
        Promise.all(
          key.split("|").map((f) => document.fonts.load(`500 20px ${f}`)),
        ),
      )
      .catch(() => undefined)
      .then(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (ready) continueRender(handle);
  }, [ready, handle]);
  return ready;
};

// --- The sequencer ----------------------------------------------------------

interface SequencerProps {
  frame: number;
  fps: number;
  pattern: SequencerTrack[];
  notes: Note[];
  playheadSpeed: number;
  bpm: number;
  swing: number;
  bar: string;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  status: string;
  mono: string;
  p: Palette;
}

/** Mono text laid out like the reference's flex row: left, right, and centred in the gap. */
const spread = (texts: string[], size: number, tracking: number) => {
  const adv = (0.6 + tracking) * size;
  const [a = 0, b = 0, c = 0] = texts.map((s) => s.length * adv);
  const gap = (CONTENT.x1 - CONTENT.x0 - a - b - c) / 2;
  return [CONTENT.x0, CONTENT.x0 + a + gap, CONTENT.x1 - c];
};

/** The step sequencer, in panel px with its origin at the panel's top-left. */
export const Sequencer = ({
  frame,
  fps,
  pattern,
  notes,
  playheadSpeed,
  bpm,
  swing,
  bar,
  headerLeft,
  headerCenter,
  headerRight,
  status,
  mono,
  p,
}: SequencerProps) => {
  const monoText = {
    fontFamily: mono,
    fontSize: MONO.size,
    fontWeight: 700,
    letterSpacing: `${MONO.tracking}em`,
    textRendering: "geometricPrecision" as const,
    whiteSpace: "pre" as const,
  };
  const head = [headerLeft, headerCenter, headerRight];
  const headX = spread(head, MONO.size, MONO.tracking);
  const foot = [
    `${String(Math.round(bpm)).padStart(3, "0")} BPM`,
    `SWING ${Math.round(swing)}%`,
    bar,
  ];
  const footX = spread(foot, MONO.size, MONO.tracking);
  const rows = Math.max(1, pattern.length);
  // Four rows were measured; any other count shares the same span.
  const rowY = (r: number) =>
    rows === 4
      ? (LANE.rows[r] ?? 0)
      : rows === 1
        ? (LANE.rows[0] + LANE.rows[3]) / 2
        : LANE.rows[0] + ((LANE.rows[3] - LANE.rows[0]) * r) / (rows - 1);
  const padPitch = rows <= 4 ? PADS.pitchY : (PADS.pitchY * 3) / (rows - 1);
  const padScale = Math.min(1, padPitch / PADS.pitchY);
  const xOf = (pos: number) => LANE.step0 + pos * LANE.step;
  const ph = playheadAt(frame, fps, playheadSpeed);
  const grid: number[] = [];
  for (let k = 0; xOf(2 * k) <= LANE.lineX1; k++) grid.push(k);
  // Labels shrink to their column: a mono glyph is 0.6em wide.
  const longest = Math.max(
    1,
    ...pattern.map((tr) => Array.from(tr.label).length),
  );
  const labelSize = Math.min(
    LANE.label.size,
    (LANE.rows[1] - LANE.rows[0]) * 0.52 * (4 / Math.max(4, rows)) * 2,
    (xOf(0) - NOTE.w - 8 - LANE.label.x) / (longest * 0.6),
  );
  const padLabelSize = Math.min(
    PADS.label.size * padScale,
    (PADS.x0 - 4 - PADS.label.x) / (longest * 0.6),
  );
  return (
    <g>
      <rect
        x={PANEL.rim / 2}
        y={PANEL.rim / 2}
        width={PANEL.w - PANEL.rim}
        height={PANEL.h - PANEL.rim}
        rx={PANEL.radius}
        fill={p.panel}
        stroke={p.rim}
        strokeWidth={PANEL.rim}
      />
      <rect
        x={PANEL.inset}
        y={PANEL.inset}
        width={PANEL.w - 2 * PANEL.inset}
        height={PANEL.h - 2 * PANEL.inset}
        rx={PANEL.innerRadius}
        fill="none"
        stroke={p.plateLine}
        strokeWidth={PANEL.innerLine}
      />
      {head.map((s, i) => (
        <SvgText
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
          key={`h${i}`}
          x={headX[i]}
          y={MONO.headerBase}
          fill={p.ink}
          style={monoText}
        >
          {s}
        </SvgText>
      ))}
      <rect
        x={LANE.x0}
        y={LANE.y0}
        width={LANE.x1 - LANE.x0}
        height={LANE.y1 - LANE.y0}
        fill={p.lane}
      />
      {grid.map((k) => (
        <rect
          key={`g${k}`}
          x={xOf(2 * k) - 0.5}
          y={LANE.gridY0}
          width={1}
          height={LANE.gridY1 - LANE.gridY0}
          fill={k % 2 === 0 ? p.beatLine : p.eighthLine}
        />
      ))}
      {pattern.map((tr, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
        <g key={`r${r}`}>
          <rect
            x={LANE.lineX0}
            y={rowY(r) - 0.5}
            width={LANE.lineX1 - LANE.lineX0}
            height={1}
            fill={p.rowLine}
          />
          <SvgText
            x={LANE.label.x}
            y={rowY(r) + labelSize * 0.349}
            fill={p.ink}
            style={{ ...monoText, fontSize: labelSize, letterSpacing: 0 }}
          >
            {tr.label}
          </SvgText>
        </g>
      ))}
      {notes.map((n) => {
        const tr = pattern[n.row];
        if (!tr || frame < n.write) return null;
        const k = (frame >= n.light ? 1 : NOTE.draft) * padScale;
        const w = NOTE.w * k;
        const h = NOTE.h * k;
        return (
          <rect
            key={`n${n.row}-${n.step}`}
            x={xOf(n.pos) - w / 2}
            y={rowY(n.row) - h / 2}
            width={w}
            height={h}
            rx={NOTE.radius * k}
            fill={tr.color}
          />
        );
      })}
      <rect
        x={xOf(ph) - PLAYHEAD.w / 2}
        y={PLAYHEAD.y0}
        width={PLAYHEAD.w}
        height={PLAYHEAD.y1 - PLAYHEAD.y0}
        fill={p.ink}
      />
      <SvgText
        x={STATUS.x}
        y={STATUS.base}
        fill={p.status}
        style={{
          ...monoText,
          fontSize: STATUS.size,
          letterSpacing: `${STATUS.tracking}em`,
        }}
      >
        {status}
      </SvgText>
      {Array.from({ length: STATUS.meterCount }, (_, i) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
          key={`m${i}`}
          x={
            STATUS.meterX1 -
            (STATUS.meterCount - i) * STATUS.meterPitch +
            (STATUS.meterPitch - STATUS.meterSize)
          }
          y={STATUS.meterY - STATUS.meterSize / 2}
          width={STATUS.meterSize}
          height={STATUS.meterSize}
          fill={i < STATUS.meterOn ? p.ink : p.meterOff}
        />
      ))}
      <rect
        x={CONTENT.x0}
        y={DIVIDER.y - DIVIDER.w / 2}
        width={CONTENT.x1 - CONTENT.x0}
        height={DIVIDER.w}
        fill={p.divider}
      />
      {pattern.map((tr, r) => {
        const y = PADS.y0 + r * padPitch;
        const h = PADS.h * padScale;
        const on = new Map(
          notes.filter((n) => n.row === r).map((n) => [n.step, n] as const),
        );
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
          <g key={`p${r}`}>
            <SvgText
              x={PADS.label.x}
              y={PADS.label.base + r * padPitch}
              fill={r === 0 ? tr.color : p.ink}
              style={{
                ...monoText,
                fontSize: padLabelSize,
                letterSpacing: 0,
              }}
            >
              {tr.label}
            </SvgText>
            {Array.from({ length: 16 }, (_, c) => {
              const x = PADS.x0 + c * PADS.pitchX;
              const n = on.get(c);
              const lit = n
                ? lightLevel(frame, n.light)
                : { color: 0, size: 0 };
              const ix = PADS.bar.ix + (PADS.lit.ix - PADS.bar.ix) * lit.size;
              const iy =
                (PADS.bar.iy + (PADS.lit.iy - PADS.bar.iy) * lit.size) *
                padScale;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
                <g key={`c${c}`}>
                  <rect
                    x={x}
                    y={y}
                    width={PADS.w}
                    height={h}
                    rx={2}
                    fill={p.padFill}
                    stroke={p.padLine}
                    strokeWidth={1}
                  />
                  <rect
                    x={x + PADS.bar.ix}
                    y={y + PADS.bar.iy * padScale}
                    width={PADS.w - 2 * PADS.bar.ix}
                    height={h - 2 * PADS.bar.iy * padScale}
                    rx={PADS.bar.radius}
                    fill={p.padBar}
                  />
                  {lit.color > 0 ? (
                    <rect
                      x={x + ix}
                      y={y + iy}
                      width={PADS.w - 2 * ix}
                      height={h - 2 * iy}
                      rx={
                        PADS.bar.radius +
                        (PADS.lit.radius - PADS.bar.radius) * lit.size
                      }
                      fill={tr.color}
                      opacity={lit.color}
                    />
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      })}
      {foot.map((s, i) => (
        <SvgText
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
          key={`f${i}`}
          x={footX[i]}
          y={MONO.footerBase}
          fill={p.ink}
          style={monoText}
        >
          {s}
        </SvgText>
      ))}
    </g>
  );
};

// --- The app window -----------------------------------------------------------

interface WindowProps {
  agents: SidebarAgent[];
  userName: string;
  userAvatarSrc?: string;
  appTitle: string;
  appBadge: string;
  shareLabel: string;
  deviceName: string;
  deviceLabel: string;
  bpm: number;
  swing: number;
  pattern: SequencerTrack[];
  markSrc?: string;
  mark?: ReactNode;
  sans: string;
  mono: string;
  p: Palette;
  /** Scale of the device pane about `DEVICE.pivot`. */
  zoom: number;
  children: ReactNode;
}

/** A filled circle avatar: an image, the snapcn mark, or the name's initial. */
const Avatar = ({
  cx,
  cy,
  d,
  agent,
  sans,
  p,
  markSrc,
  mark,
}: {
  cx: number;
  cy: number;
  d: number;
  agent: SidebarAgent;
  sans: string;
  p: Palette;
  markSrc?: string;
  mark?: ReactNode;
}) => {
  if (agent.avatarSrc)
    return (
      <image
        href={agent.avatarSrc}
        x={cx - d / 2}
        y={cy - d / 2}
        width={d}
        height={d}
        preserveAspectRatio="xMidYMid slice"
      />
    );
  if (agent.mark) {
    const s = (d * 0.62) / SNAPCN_MARK.width;
    return (
      <g>
        <circle
          cx={cx}
          cy={cy}
          r={d / 2 - 0.75}
          fill={p.card}
          stroke={p.cardLine}
          strokeWidth={1.5}
        />
        {mark ? (
          <foreignObject
            x={cx - d * 0.31}
            y={cy - d * 0.31}
            width={d * 0.62}
            height={d * 0.62}
          >
            {mark}
          </foreignObject>
        ) : markSrc ? (
          <image
            href={markSrc}
            x={cx - d * 0.31}
            y={cy - d * 0.31}
            width={d * 0.62}
            height={d * 0.62}
          />
        ) : (
          <path
            d={SNAPCN_MARK.path}
            fill={agent.color}
            transform={`translate(${cx - (SNAPCN_MARK.width * s) / 2} ${cy - (SNAPCN_MARK.height * s) / 2}) scale(${s})`}
          />
        )}
      </g>
    );
  }
  return (
    <g>
      <circle cx={cx} cy={cy} r={d / 2} fill={agent.color} />
      <SvgText
        x={cx}
        y={cy + d * 0.16}
        textAnchor="middle"
        fill="#ffffff"
        style={{ fontFamily: sans, fontSize: d * 0.44, fontWeight: 600 }}
      >
        {Array.from(agent.name.trim())[0]?.toUpperCase() ?? ""}
      </SvgText>
    </g>
  );
};

const Card = ({
  x,
  y,
  w,
  h,
  p,
  r = 8,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  p: Palette;
  r?: number;
}) => (
  <rect
    x={x + 1}
    y={y + 1}
    width={w - 2}
    height={h - 2}
    rx={r}
    fill={p.card}
    stroke={p.cardLine}
    strokeWidth={2}
  />
);

/** The desktop app around the sequencer, in window px. */
export const AppWindow = ({
  agents,
  userName,
  userAvatarSrc,
  appTitle,
  appBadge,
  shareLabel,
  deviceName,
  deviceLabel,
  bpm,
  swing,
  pattern,
  markSrc,
  mark,
  sans,
  mono,
  p,
  zoom,
  children,
}: WindowProps) => {
  const text = (size: number, weight = 500) => ({
    fontFamily: sans,
    fontSize: size,
    fontWeight: weight,
    textRendering: "geometricPrecision" as const,
    whiteSpace: "pre" as const,
  });
  const monoText = (size: number, weight = 700, tracking = 0.07) => ({
    fontFamily: mono,
    fontSize: size,
    fontWeight: weight,
    letterSpacing: `${tracking}em`,
    textRendering: "geometricPrecision" as const,
    whiteSpace: "pre" as const,
  });
  const R = WIN.rows;
  // Lay out the agents under their section headings, in order of first use.
  const laid: {
    kind: "label" | "agent";
    y: number;
    i: number;
    text: string;
  }[] = [];
  let y = WIN.rows.first - WIN.section.toFirst;
  let last = "";
  // Rows stop where they would reach Marketplace.
  const fits = (rowY: number) => rowY + R.subGap + 30 < WIN.market.base - 24;
  agents.forEach((a, i) => {
    const sec = a.section ?? "";
    if (!fits(y + (sec !== last && sec ? WIN.section.toFirst : 0))) return;
    if (sec !== last) {
      if (laid.length) y += WIN.section.after - R.pitch;
      if (sec) {
        laid.push({ kind: "label", y, i, text: sec });
        y += WIN.section.toFirst;
      }
      last = sec;
    }
    laid.push({ kind: "agent", y, i, text: a.name });
    y += R.pitch;
  });
  const subFont = `500 ${R.subSize}px ${sans}`;
  const pillFont = `500 ${WIN.pill.size}px ${sans}`;
  const badgeW = appBadge ? textWidth(` ${appBadge}`, pillFont) : 0;
  // The pill is centred, so it may grow until either side would meet a button.
  const pillMax =
    2 *
    Math.min(
      WIN.pill.cx - (WIN.back.x + WIN.back.r + 24),
      WIN.more.x - WIN.more.r - 24 - WIN.pill.cx,
    );
  const title = truncate(
    appTitle,
    pillMax -
      (WIN.pill.padL +
        WIN.pill.globe / 2 +
        WIN.pill.gap +
        badgeW +
        WIN.pill.padR),
    (t) => textWidth(t, pillFont),
  );
  const titleW = textWidth(title, pillFont);
  const pillW =
    WIN.pill.padL +
    WIN.pill.globe / 2 +
    WIN.pill.gap +
    titleW +
    badgeW +
    WIN.pill.padR;
  const pillX = WIN.pill.cx - pillW / 2;
  const shareFont = `500 ${WIN.share.size}px ${sans}`;
  const share = truncate(
    shareLabel,
    WIN.share.x1 -
      (WIN.more.x + WIN.more.r + 10) -
      (WIN.share.padX * 2 + WIN.share.icon + WIN.share.gap),
    (t) => textWidth(t, shareFont),
  );
  const shareW = textWidth(share, shareFont);
  const shareBoxW =
    WIN.share.padX * 2 + WIN.share.icon + WIN.share.gap + shareW;
  const shareX = WIN.share.x1 - shareBoxW;
  const knobs = [
    {
      label: "SWING",
      value: String(Math.round(swing)),
      color: pattern[1]?.color ?? "#ff9700",
      a: -30,
    },
    {
      label: "TONE",
      value: "68",
      color: pattern[3]?.color ?? "#1185fc",
      a: 40,
    },
    {
      label: "DRIVE",
      value: "38",
      color: pattern[2]?.color ?? "#00cb72",
      a: -20,
    },
    { label: "LEVEL", value: "74", color: "#e83e8c", a: 60 },
  ];
  return (
    <g>
      <defs>
        <filter id="seqapp-lift" x="-10%" y="-30%" width="120%" height="180%">
          <feDropShadow
            dy={2}
            stdDeviation={3}
            floodColor={p.shadow}
            floodOpacity={0.06}
          />
        </filter>
        <filter id="seqapp-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={SHADOW.blur} />
        </filter>
        <clipPath id="seqapp-win">
          <rect width={WIN.w} height={WIN.h} rx={WIN.radius} />
        </clipPath>
      </defs>
      <rect
        y={SHADOW.y}
        width={WIN.w}
        height={WIN.h}
        rx={WIN.radius}
        fill={p.shadow}
        opacity={SHADOW.alpha}
        filter="url(#seqapp-shadow)"
      />
      <g clipPath="url(#seqapp-win)">
        <rect width={WIN.w} height={WIN.h} fill={p.window} />
        <rect width={WIN.sidebar} height={WIN.h} fill={p.sidebar} />
        <rect
          x={WIN.sidebar}
          width={WIN.w - WIN.sidebar}
          height={WIN.topbar}
          fill={p.topbar}
        />
        <rect
          x={WIN.sidebar}
          y={WIN.topbar - 1}
          width={WIN.w - WIN.sidebar}
          height={1.5}
          fill={p.hairline}
        />
        {/* traffic lights */}
        {["#fb5d60", "#ffbd35", "#1fcf31"].map((c, i) => (
          <circle
            key={c}
            cx={WIN.lights.x[i]}
            cy={WIN.lights.y}
            r={WIN.lights.r}
            fill={c}
          />
        ))}
        <g stroke={p.muted} strokeWidth={2.4} fill="none" strokeLinecap="round">
          <rect
            x={WIN.toggle.x - 11}
            y={WIN.toggle.y - 9}
            width={22}
            height={18}
            rx={4}
          />
          <line
            x1={WIN.toggle.x - 4}
            y1={WIN.toggle.y - 9}
            x2={WIN.toggle.x - 4}
            y2={WIN.toggle.y + 9}
          />
          <line
            x1={WIN.plus.x - 10}
            y1={WIN.plus.y}
            x2={WIN.plus.x + 10}
            y2={WIN.plus.y}
          />
          <line
            x1={WIN.plus.x}
            y1={WIN.plus.y - 10}
            x2={WIN.plus.x}
            y2={WIN.plus.y + 10}
          />
        </g>
        {/* search */}
        <rect
          x={WIN.search.x}
          y={WIN.search.y}
          width={WIN.search.w}
          height={WIN.search.h}
          rx={WIN.search.radius}
          fill={p.field}
        />
        <g stroke={p.muted} strokeWidth={2.2} fill="none" strokeLinecap="round">
          <circle
            cx={WIN.search.icon - 1.5}
            cy={WIN.search.y + WIN.search.h / 2 - 1.5}
            r={6.5}
          />
          <line
            x1={WIN.search.icon + 3.3}
            y1={WIN.search.y + WIN.search.h / 2 + 3.3}
            x2={WIN.search.icon + 7.5}
            y2={WIN.search.y + WIN.search.h / 2 + 7.5}
          />
        </g>
        <SvgText
          x={WIN.search.textX}
          y={WIN.search.base}
          fill={p.muted}
          style={text(WIN.search.size)}
        >
          Search
        </SvgText>
        {/* agents */}
        {laid.map((row) => {
          if (row.kind === "label")
            return (
              <SvgText
                key={`s${row.i}`}
                x={WIN.section.x}
                y={row.y}
                fill={p.muted}
                style={text(WIN.section.size)}
              >
                {truncate(row.text, WIN.sidebar - WIN.section.x - 16, (t) =>
                  textWidth(t, `500 ${WIN.section.size}px ${sans}`),
                )}
              </SvgText>
            );
          const a = agents[row.i];
          if (!a) return null;
          return (
            <g key={`a${row.i}`}>
              {row.i === 0 ? (
                <rect
                  x={WIN.highlight.x}
                  y={row.y + WIN.highlight.dy}
                  width={WIN.highlight.w}
                  height={WIN.highlight.h}
                  rx={WIN.highlight.radius}
                  fill={p.selected}
                />
              ) : null}
              <Avatar
                cx={R.avatarX}
                cy={row.y + R.avatarDy}
                d={R.avatar}
                agent={a}
                sans={sans}
                p={p}
                markSrc={markSrc}
                mark={mark}
              />
              <SvgText
                x={R.nameX}
                y={row.y}
                fill={p.text}
                style={text(R.nameSize)}
              >
                {truncate(a.name, R.subRight - R.nameX, (t) =>
                  textWidth(t, `500 ${R.nameSize}px ${sans}`),
                )}
              </SvgText>
              <SvgText
                x={R.nameX}
                y={row.y + R.subGap}
                fill={p.muted}
                style={text(R.subSize)}
              >
                {truncate(a.subtitle, R.subRight - R.nameX, (s) =>
                  textWidth(s, subFont),
                )}
              </SvgText>
            </g>
          );
        })}
        {/* marketplace + user */}
        <g stroke={p.text} strokeWidth={2.2} fill="none" strokeLinejoin="round">
          <path
            d={`M${WIN.market.icon - 10} ${WIN.market.base - 18} h20 l2 7 a4 4 0 0 1 -8 0 a4 4 0 0 1 -8 0 a4 4 0 0 1 -8 0 z M${WIN.market.icon - 9} ${WIN.market.base - 8} v11 h18 v-11`}
          />
        </g>
        <SvgText
          x={WIN.market.textX}
          y={WIN.market.base}
          fill={p.text}
          style={text(WIN.market.size)}
        >
          Marketplace
        </SvgText>
        {userAvatarSrc ? (
          <image
            href={userAvatarSrc}
            x={WIN.user.avatar - WIN.user.r}
            y={WIN.user.y - WIN.user.r}
            width={WIN.user.r * 2}
            height={WIN.user.r * 2}
            preserveAspectRatio="xMidYMid slice"
          />
        ) : (
          <Avatar
            cx={WIN.user.avatar}
            cy={WIN.user.y}
            d={WIN.user.r * 2}
            agent={{
              name: userName,
              subtitle: "",
              color: mixOklch(p.muted, p.text, 0.35),
            }}
            sans={sans}
            p={p}
          />
        )}
        <SvgText
          x={WIN.user.textX}
          y={WIN.user.base}
          fill={p.text}
          style={text(WIN.market.size)}
        >
          {truncate(
            userName,
            WIN.user.dotX - WIN.user.dot - 14 - WIN.user.textX,
            (t) => textWidth(t, `500 ${WIN.market.size}px ${sans}`),
          )}
        </SvgText>
        <circle
          cx={WIN.user.dotX}
          cy={WIN.user.y}
          r={WIN.user.dot}
          fill="#1e836e"
        />
        {/* top bar */}
        <circle
          cx={WIN.back.x}
          cy={WIN.back.y}
          r={WIN.back.r}
          fill={p.card}
          stroke={p.cardLine}
          strokeWidth={1.5}
        />
        <path
          d={`M${WIN.back.x + 3} ${WIN.back.y - 8} l-8 8 l8 8`}
          stroke={p.text}
          strokeWidth={2.4}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x={pillX}
          y={WIN.pill.y}
          width={pillW}
          height={WIN.pill.h}
          rx={WIN.pill.h / 2}
          fill={p.pill}
          stroke={p.cardLine}
          strokeWidth={1.5}
          filter="url(#seqapp-lift)"
        />
        <g stroke={p.text} strokeWidth={2} fill="none">
          <circle
            cx={pillX + WIN.pill.padL}
            cy={WIN.pill.y + WIN.pill.h / 2}
            r={10}
          />
          <ellipse
            cx={pillX + WIN.pill.padL}
            cy={WIN.pill.y + WIN.pill.h / 2}
            rx={4.5}
            ry={10}
          />
          <line
            x1={pillX + WIN.pill.padL - 10}
            y1={WIN.pill.y + WIN.pill.h / 2}
            x2={pillX + WIN.pill.padL + 10}
            y2={WIN.pill.y + WIN.pill.h / 2}
          />
        </g>
        <SvgText
          x={pillX + WIN.pill.padL + WIN.pill.globe / 2 + WIN.pill.gap}
          y={WIN.pill.y + WIN.pill.h / 2 + 7.3}
          style={text(WIN.pill.size)}
        >
          <tspan fill={p.text}>{title}</tspan>
          {appBadge ? <tspan fill={p.muted}>{` ${appBadge}`}</tspan> : null}
        </SvgText>
        <circle
          cx={WIN.more.x}
          cy={WIN.more.y}
          r={WIN.more.r}
          fill={p.card}
          stroke={p.cardLine}
          strokeWidth={1.5}
        />
        {[-6, 0, 6].map((d) => (
          <circle
            key={d}
            cx={WIN.more.x + d}
            cy={WIN.more.y}
            r={1.8}
            fill={p.text}
          />
        ))}
        <rect
          x={shareX}
          y={WIN.share.y}
          width={shareBoxW}
          height={WIN.share.h}
          rx={WIN.share.h / 2}
          fill={p.text}
        />
        <g
          stroke={p.window}
          strokeWidth={2.2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d={`M${shareX + WIN.share.padX + 8} ${WIN.share.y + 17} v14 M${shareX + WIN.share.padX + 3.5} ${WIN.share.y + 21.5} l4.5 -4.5 l4.5 4.5 M${shareX + WIN.share.padX} ${WIN.share.y + 30} v5 h16 v-5`}
          />
        </g>
        <SvgText
          x={shareX + WIN.share.padX + WIN.share.icon + WIN.share.gap}
          y={WIN.share.y + WIN.share.h / 2 + 7.5}
          fill={p.window}
          style={text(WIN.share.size)}
        >
          {share}
        </SvgText>
        {/* device header */}
        <rect
          x={WIN.logo.x}
          y={WIN.logo.y}
          width={WIN.logo.w}
          height={WIN.logo.h}
          rx={WIN.logo.radius}
          fill={p.text}
        />
        {[0, 1, 2].map((i) => (
          <rect
            key={i}
            x={
              WIN.logo.x +
              WIN.logo.bar.x -
              WIN.logo.bar.w / 2 +
              i * WIN.logo.bar.pitch
            }
            y={WIN.logo.y + WIN.logo.bar.foot - WIN.logo.bar.h[i]}
            width={WIN.logo.bar.w}
            height={WIN.logo.bar.h[i]}
            fill={p.window}
          />
        ))}
        <SvgText
          x={WIN.device.x}
          y={WIN.device.labelBase}
          fill={p.text}
          style={monoText(WIN.device.labelSize, 700, 0.2)}
        >
          {deviceLabel}
        </SvgText>
        <SvgText
          x={WIN.device.x}
          y={WIN.device.base}
          fill={p.text}
          style={{ ...text(WIN.device.size, 700), letterSpacing: "-0.02em" }}
        >
          {deviceName}
        </SvgText>
        <g
          transform={`translate(${DEVICE.pivot[0]} ${DEVICE.pivot[1]}) scale(${zoom}) translate(${-DEVICE.pivot[0]} ${-DEVICE.pivot[1]})`}
        >
          <PixelFrame s={zoom} ty={(1 - zoom) * DEVICE.pivot[1]}>
            {/* sequencer */}
            <g transform={`translate(${WIN.seq.x} ${WIN.seq.y})`}>
              <PixelFrame ty={WIN.seq.y}>{children}</PixelFrame>
            </g>
            {/* right column */}
            <Card
              x={WIN.tempo.x}
              y={WIN.tempo.y}
              w={WIN.tempo.w}
              h={WIN.tempo.h}
              p={p}
            />
            <SvgText
              x={WIN.tempo.x + WIN.tempo.w / 2}
              y={WIN.tempo.titleBase}
              textAnchor="middle"
              fill={p.text}
              style={monoText(11.2)}
            >
              DATA / TEMPO
            </SvgText>
            <circle
              cx={WIN.tempo.knob[0]}
              cy={WIN.tempo.knob[1]}
              r={WIN.tempo.ring}
              fill={p.card}
              stroke={p.cardLine}
              strokeWidth={2}
            />
            <circle
              cx={WIN.tempo.knob[0]}
              cy={WIN.tempo.knob[1]}
              r={WIN.tempo.disc}
              fill={p.padBar}
            />
            {/* the pointer: a lighter stroke from the hub toward eleven o'clock */}
            <line
              x1={
                WIN.tempo.knob[0] -
                WIN.tempo.disc * 0.1 * Math.sin(KNOB_POINTER)
              }
              y1={
                WIN.tempo.knob[1] -
                WIN.tempo.disc * 0.1 * Math.cos(KNOB_POINTER)
              }
              x2={
                WIN.tempo.knob[0] -
                WIN.tempo.disc * 0.85 * Math.sin(KNOB_POINTER)
              }
              y2={
                WIN.tempo.knob[1] -
                WIN.tempo.disc * 0.85 * Math.cos(KNOB_POINTER)
              }
              stroke={mixOklch(p.padBar, p.card, 0.35)}
              strokeWidth={4}
              strokeLinecap="round"
            />
            <rect
              x={WIN.tempo.field.x}
              y={WIN.tempo.field.y}
              width={WIN.tempo.field.w}
              height={WIN.tempo.field.h}
              fill={p.padFill}
              stroke={p.cardLine}
              strokeWidth={1.5}
            />
            <SvgText
              x={WIN.tempo.field.x + WIN.tempo.field.w / 2}
              y={WIN.tempo.field.y + WIN.tempo.field.h / 2 + 3.5}
              textAnchor="middle"
              fill={p.text}
              style={monoText(11.2)}
            >
              {String(Math.round(bpm))}
            </SvgText>
            {[
              ["SEQ", "STEPS"],
              ["TIME", "OFFSETS"],
              ["DILLA", "FEEL"],
              ["GRID", "A/B"],
            ].map(([a, b], i) => {
              const x = WIN.cards.xs[i % 2] ?? 0;
              const cy = WIN.cards.rows[Math.floor(i / 2)] ?? 0;
              return (
                <g key={a}>
                  <Card x={x} y={cy} w={WIN.cards.w} h={WIN.cards.h} p={p} />
                  {i >= 2 ? (
                    <circle
                      cx={x + 12}
                      cy={cy + 18}
                      r={4}
                      fill={i === 2 ? "#e7a634" : "#a9a9a9"}
                    />
                  ) : null}
                  <SvgText
                    x={x + WIN.cards.w / 2 + (i >= 2 ? WIN.cards.dotShift : 0)}
                    y={cy + WIN.cards.h / 2 + 2}
                    textAnchor="middle"
                    fill={p.text}
                    style={monoText(10)}
                  >
                    {a}
                  </SvgText>
                  <SvgText
                    x={x + WIN.cards.w / 2 + (i >= 2 ? WIN.cards.dotShift : 0)}
                    y={cy + WIN.cards.h / 2 + 14}
                    textAnchor="middle"
                    fill={i === 0 ? p.text : p.muted}
                    style={monoText(8.85, i === 0 ? 700 : 500)}
                  >
                    {b}
                  </SvgText>
                </g>
              );
            })}
            {[
              ["QNTZ", "1/16"],
              ["SYNC", "INT"],
              ["MIDI", "01"],
              ["RAM", "32M"],
            ].map(([a, b], i) => {
              const x = WIN.minis.xs[i % 2] ?? 0;
              const my = WIN.minis.rows[Math.floor(i / 2)] ?? 0;
              return (
                <g key={a}>
                  <Card
                    x={x}
                    y={my}
                    w={WIN.minis.w}
                    h={WIN.minis.h}
                    p={p}
                    r={4}
                  />
                  <SvgText
                    x={x + 7.6}
                    y={my + 16}
                    fill={p.text}
                    style={monoText(8.85)}
                  >
                    {a}
                  </SvgText>
                  <SvgText
                    x={x + 9}
                    y={my + 30}
                    fill={p.muted}
                    style={monoText(8.25, 500)}
                  >
                    {b}
                  </SvgText>
                </g>
              );
            })}
            {/* micro time */}
            <Card
              x={WIN.micro.x}
              y={WIN.micro.y}
              w={WIN.micro.w}
              h={WIN.micro.h}
              p={p}
            />
            <SvgText
              x={WIN.micro.labelX}
              y={WIN.micro.labelBase}
              fill={p.text}
              style={monoText(11.2)}
            >
              MICRO TIME
            </SvgText>
            <SvgText
              x={WIN.micro.labelX}
              y={WIN.micro.subBase}
              fill={p.muted}
              style={monoText(8.25, 500)}
            >
              - RUSH / + DRAG
            </SvgText>
            <rect
              x={WIN.micro.sep - 0.75}
              y={WIN.micro.cardY}
              width={1.5}
              height={WIN.micro.cardH}
              fill={p.cardLine}
            />
            {pattern.slice(0, 4).map((tr, i) => {
              const x = WIN.micro.cards[i] ?? 0;
              const name = ["KICK", "SNARE", "HATS", "CHOP"][i] ?? tr.label;
              const off = ["+9ms", "-14ms", "GRID", "+18ms"][i] ?? "";
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
                <g key={`mc${i}`}>
                  <Card
                    x={x}
                    y={WIN.micro.cardY}
                    w={WIN.micro.cardW}
                    h={WIN.micro.cardH}
                    p={p}
                  />
                  <rect
                    x={x + 10}
                    y={WIN.micro.cardY + 22}
                    width={6}
                    height={15}
                    rx={1.5}
                    fill={tr.color}
                  />
                  <SvgText
                    x={x + 25}
                    y={WIN.micro.labelBase2}
                    fill={p.text}
                    style={monoText(10.5)}
                  >
                    {name}
                  </SvgText>
                  <SvgText
                    x={x + WIN.micro.cardW - 11}
                    y={WIN.micro.labelBase2 - 2}
                    textAnchor="end"
                    fill={p.muted}
                    style={monoText(8.3, 500)}
                  >
                    {off}
                  </SvgText>
                </g>
              );
            })}
            {/* transport */}
            <Card
              x={WIN.transport.x}
              y={WIN.transport.y}
              w={WIN.transport.w}
              h={WIN.transport.h}
              p={p}
            />
            <SvgText
              x={WIN.micro.labelX}
              y={WIN.transport.labelBase}
              fill={p.text}
              style={monoText(10.5)}
            >
              TRANSPORT
            </SvgText>
            <SvgText
              x={WIN.transport.x + WIN.transport.w - 14}
              y={WIN.transport.labelBase}
              textAnchor="end"
              fill={p.muted}
              style={monoText(7.65, 500)}
            >
              LOCATE / PLAY / RECORD
            </SvgText>
            {["STOP", "PLAY", "PATT", "LOCATE"].map((label, i) => {
              const x = WIN.transport.buttons[i] ?? 0;
              const on = i === 1;
              const cx = x + WIN.transport.btnW / 2;
              const iy = WIN.transport.btnY + 38;
              const ink = on ? p.accentText : p.text;
              return (
                <g key={label}>
                  {on ? (
                    <rect
                      x={x}
                      y={WIN.transport.btnY}
                      width={WIN.transport.btnW}
                      height={WIN.transport.btnH}
                      rx={6}
                      fill={p.accent}
                    />
                  ) : (
                    <Card
                      x={x}
                      y={WIN.transport.btnY}
                      w={WIN.transport.btnW}
                      h={WIN.transport.btnH}
                      p={p}
                      r={6}
                    />
                  )}
                  {i === 0 ? (
                    <rect
                      x={cx - 6}
                      y={iy - 6}
                      width={12}
                      height={12}
                      fill={ink}
                    />
                  ) : null}
                  {i === 1 ? (
                    <path
                      d={`M${cx - 6} ${iy - 8} l14 8 l-14 8 z`}
                      fill={ink}
                    />
                  ) : null}
                  {i === 2 ? (
                    <SvgText
                      x={cx}
                      y={iy + 7}
                      textAnchor="middle"
                      fill={ink}
                      style={text(20, 600)}
                    >
                      A
                    </SvgText>
                  ) : null}
                  {i === 3 ? (
                    <path
                      d={`M${cx - 12} ${iy} l11 -7 v14 z M${cx} ${iy} l11 -7 v14 z`}
                      fill={ink}
                    />
                  ) : null}
                  <SvgText
                    x={cx}
                    y={iy + 25}
                    textAnchor="middle"
                    fill={ink}
                    style={monoText(8.85)}
                  >
                    {label}
                  </SvgText>
                </g>
              );
            })}
            {/* knobs */}
            <Card
              x={WIN.knobs.x}
              y={WIN.knobs.y}
              w={WIN.knobs.w}
              h={WIN.knobs.h}
              p={p}
            />
            {knobs.map((k, i) => {
              const cx = WIN.knobs.xs[i] ?? 0;
              const a = (k.a * Math.PI) / 180;
              return (
                <g key={k.label}>
                  <circle
                    cx={cx}
                    cy={WIN.knobs.cy}
                    r={WIN.knobs.r - 1.5}
                    fill={p.card}
                    stroke={k.color}
                    strokeWidth={3}
                  />
                  <line
                    x1={cx + Math.sin(a) * 9}
                    y1={WIN.knobs.cy - Math.cos(a) * 9}
                    x2={cx + Math.sin(a) * 21}
                    y2={WIN.knobs.cy - Math.cos(a) * 21}
                    stroke={p.cardLine}
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                  <SvgText
                    x={cx}
                    y={WIN.knobs.labelBase}
                    textAnchor="middle"
                    fill={p.text}
                    style={monoText(8.85)}
                  >
                    {k.label}
                  </SvgText>
                  <SvgText
                    x={cx}
                    y={WIN.knobs.valueBase}
                    textAnchor="middle"
                    fill={p.muted}
                    style={monoText(7.65, 500)}
                  >
                    {k.value}
                  </SvgText>
                </g>
              );
            })}
            <Card
              x={WIN.dots.x}
              y={WIN.dots.y}
              w={WIN.dots.w}
              h={WIN.dots.h}
              p={p}
            />
            {Array.from({ length: WIN.dots.cols * WIN.dots.rows }, (_, i) => (
              <circle
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid, the index is the position
                key={`d${i}`}
                cx={WIN.dots.x0 + (i % WIN.dots.cols) * WIN.dots.px}
                cy={WIN.dots.y0 + Math.floor(i / WIN.dots.cols) * WIN.dots.py}
                r={2.6}
                fill={p.padBar}
              />
            ))}
          </PixelFrame>
        </g>
      </g>
    </g>
  );
};

// --- The scene --------------------------------------------------------------

export interface SequencerAppProps {
  /** Rows of the sequencer: label, colour, 16 steps (`x` hit, `.` rest). */
  pattern?: SequencerTrack[];
  bpm?: number;
  /** Swing in percent: 50 is straight. Hits without a `nudge` swing by it. */
  swing?: number;
  /** Footer right: bar counter. */
  bar?: string;
  /** Header row, left to right. */
  headerLeft?: string;
  headerCenter?: string;
  headerRight?: string;
  /** Status under the lane. */
  status?: string;
  /** The device's name in the window, and the small label above it. */
  deviceName?: string;
  deviceLabel?: string;
  /** The document pill in the window's top bar, and its muted badge. */
  appTitle?: string;
  appBadge?: string;
  shareLabel?: string;
  /** Sidebar agents, grouped by `section` in order of first use. The first is selected. */
  agents?: SidebarAgent[];
  userName?: string;
  /** The user's avatar image. Left out, their initial. */
  userAvatarSrc?: string;
  /** The snapcn mark for agents with `mark: true`, as an image URL. */
  markSrc?: string;
  /** Or as a node, for code. */
  mark?: ReactNode;
  /** Which shots to play: the close-up, the app window, or both cut together. */
  shot?: "both" | "closeup" | "window";
  /** Playhead speed in steps per second. */
  playheadSpeed?: number;
  speed?: number;
  /** The window's sans: a label from `fonts.ts` or a CSS family you have loaded. Defaults to Geist. */
  fontFamily?: string;
  /** The sequencer's monospaced face. Defaults to IBM Plex Mono. */
  monoFamily?: string;
  /** The hardware panel's paint. */
  panelColor?: string;
  /** The page behind the window: top and bottom of its wash. */
  backdrop?: [string, string];
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

/** The tempo knob's pointer, radians left of straight up. */
const KNOB_POINTER = 0.26;

const STAGE_W = 1280;
const STAGE_H = 720;

/**
 * Sequencer App: a close-up of a hardware step sequencer while a pattern is written
 * into it — each hit lands as a small draft block, then snaps to full size as its pad
 * lights below — with the playhead sweeping the lane. Hard cut to the desktop app it
 * lives in: sidebar of agents, a title pill, the device pane with its cards, knobs
 * and transport, and the same sequencer still playing, while the camera eases out.
 *
 * Measured off a 1280x720 30fps recording, frame by frame: both cameras (registered
 * per frame, tables in `data.ts`), the playhead (3.89 px a frame, dead linear, same
 * speed after the cut), every note's write and light frame, the pads' two-step light
 * (colour in 3 frames, then the bar swells), and the device pane's 2% settle after
 * the cut. One `Sequencer` is drawn once and placed in both shots.
 */
export const SequencerApp = ({
  pattern = DEFAULT_PATTERN,
  bpm = 92,
  swing = 62,
  bar = "BAR 01 / 01",
  headerLeft = "DILLA FEEL / ON",
  headerCenter = "SEQ A01",
  headerRight = "AUDIO: STANDBY",
  status = "READY",
  deviceName = "DT–96",
  deviceLabel = "POCKET TIME",
  appTitle = "Synthesizer demo",
  appBadge = "Public",
  shareLabel = "Share",
  agents = DEFAULT_AGENTS,
  userName = "Maya Gao",
  userAvatarSrc,
  markSrc,
  mark,
  shot = "both",
  playheadSpeed = PLAYHEAD.speed,
  speed = 1,
  fontFamily,
  monoFamily,
  panelColor,
  backdrop,
  theme,
  mode,
}: SequencerAppProps) => {
  const frame = useCurrentFrame() * speed;
  const { width, height, fps } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const dark = mode === "dark";
  const sans = resolveFont(fontFamily) ?? resolveFont(t.fontFamily) ?? GEIST;
  const mono = resolveFont(monoFamily) ?? monoFamily ?? PLEX_MONO;
  useFontsReady([sans, mono]);
  const p = palette(
    t,
    panelColor ?? (dark ? mixOklch(t.card, t.foreground, 0.07) : "#e9eced"),
  );
  const [top, bottom] =
    backdrop ??
    (dark ? [t.background, mixOklch(t.background, t.card, 0.6)] : BACKDROP);
  const k = Math.min(width / STAGE_W, height / STAGE_H);
  const notes = schedule(pattern, swing);
  // One clock for the whole film: the window shot starts where the close-up cut.
  const f = shot === "window" ? CLOSEUP_FRAMES + frame : frame;
  const inWindow =
    shot === "window" || (shot === "both" && f >= CLOSEUP_FRAMES);
  const seq = (clock: number) => (
    <Sequencer
      frame={clock}
      fps={fps}
      pattern={pattern}
      notes={notes}
      playheadSpeed={playheadSpeed}
      bpm={bpm}
      swing={swing}
      bar={bar}
      headerLeft={headerLeft}
      headerCenter={headerCenter}
      headerRight={headerRight}
      status={status}
      mono={mono}
      p={p}
    />
  );
  let cam: { x: number; y: number; s: number };
  let body: ReactNode;
  if (!inWindow) {
    const s = sample(CAM_CLOSEUP.s, f);
    const tx = sample(CAM_CLOSEUP.tx, f);
    const ty = sample(CAM_CLOSEUP.ty, f);
    const [ox, oy] = CAM_CLOSEUP.origin;
    cam = { x: s * ox + tx + 0.5 * (1 - s), y: s * oy + ty + 0.5 * (1 - s), s };
    body = seq(f);
  } else {
    const g = f - CLOSEUP_FRAMES;
    const s = sample(CAM_WINDOW.s, g);
    const tx = sample(CAM_WINDOW.tx, g);
    const ty = sample(CAM_WINDOW.ty, g);
    cam = {
      x: s * WIN_EDGE[0] + tx + 0.5 * (1 - s),
      y: s * WIN_EDGE[1] + ty + 0.5 * (1 - s),
      s: s * WIN_K,
    };
    body = (
      <AppWindow
        agents={agents}
        userName={userName}
        userAvatarSrc={userAvatarSrc}
        appTitle={appTitle}
        appBadge={appBadge}
        shareLabel={shareLabel}
        deviceName={deviceName}
        deviceLabel={deviceLabel}
        bpm={bpm}
        swing={swing}
        pattern={pattern}
        markSrc={markSrc}
        mark={mark}
        sans={sans}
        mono={mono}
        p={p}
        zoom={DEVICE.settle.reduce<number>(
          (z, k) => z + k.amp * Math.exp(-g / k.tau),
          DEVICE.zoom,
        )}
      >
        {seq(WINDOW_CLOCK + g)}
      </AppWindow>
    );
  }
  return (
    <AbsoluteFill style={{ background: `linear-gradient(${top}, ${bottom})` }}>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0 }}
      >
        <g
          transform={`translate(${(width - STAGE_W * k) / 2} ${(height - STAGE_H * k) / 2}) scale(${k})`}
        >
          <g transform={`translate(${cam.x} ${cam.y}) scale(${cam.s})`}>
            <PixelFrame s={k} ty={(height - STAGE_H * k) / 2}>
              <PixelFrame s={cam.s} ty={cam.y}>
                {body}
              </PixelFrame>
            </PixelFrame>
          </g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** Frames at 30fps for a shot choice and speed. */
export const sequencerAppDuration = (
  shot: SequencerAppProps["shot"] = "both",
  speed = 1,
) =>
  Math.ceil(
    (shot === "closeup"
      ? CLOSEUP_FRAMES
      : shot === "window"
        ? WINDOW_FRAMES
        : CLOSEUP_FRAMES + WINDOW_FRAMES) / speed,
  );

export default SequencerApp;
