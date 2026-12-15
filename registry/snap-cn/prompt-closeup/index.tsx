"use client";

import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  interpolate,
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
  BLINK,
  CARET_LIMIT,
  CENTRE_Y,
  CHAR_BEAT,
  DELAY,
  END_HOLD,
  END_RIGHT,
  LAYOUT,
  type Layout,
  NUDGE,
  PAINT,
  PAN,
  PULL,
  PUSH,
  SHADOW_ALPHA,
  START_LEFT,
  WORD_BEAT,
  WORDS_AT_ONCE,
} from "./data";

/**
 * Prompt Close-up — an extreme close-up of a chat composer as a prompt is typed in.
 *
 * What the viewer sees: a white pill on a near-white page, so close it fills the
 * frame — a "+" in a grey disc and a grey placeholder. The first words land whole,
 * then the rest types in key by key behind a black caret. The camera nudges as the
 * words land, then glides right past the end of the prompt to reveal a microphone
 * and a round black send button, and pulls back as the caret blinks off.
 *
 * What was measured (68 frames of a 1280×720 30fps reference, BT.709, 4:2:0):
 * - Keys: the first two words land on beats 8.5 frames apart, then one character
 *   per 1.8 frames, each on frame `ceil(k · 1.8)` — exactly the reference's
 *   2,2,2,2,1 rhythm (16.7 keys/s on a 30fps clock).
 * - Camera: a 6-frame ease-out nudge of 18.7px as the second word lands; a
 *   cubic-bezier glide from the left end to the right end; a 0.6% push-in over the
 *   opening and a pull-back over the last 14 frames. Modelled curves,
 *   checked against the reference but not yet fitted frame by frame.
 * - Composer: pill 300.9px tall (fully round), hairline border, a very soft drop
 *   shadow (offset 17, sigma 24, 6.4%); the disc and the send button share a radius and
 *   sit concentric with the pill's round ends. Caret 6.6 × 104px.
 * - Type: the reference face is a commercial grotesk; Geist 400 is the free fit.
 */

const { fontFamily: GEIST, waitUntilDone: geistDone } = loadGeist("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

// --- Schedule ---------------------------------------------------------------

export interface TypingOptions {
  /** Frame of the first key. */
  delay?: number;
  /** Leading words that land whole, one per `wordBeat`. */
  wordsAtOnce?: number;
  /** Frames between whole words. */
  wordBeat?: number;
  /** Keys per second once typing goes character by character. */
  charsPerSecond?: number;
  fps?: number;
}

/**
 * The frame each character of `text` appears on. Whole words share their frame.
 * Keys land on `delay + ceil(t)` where `t` advances `wordBeat` per leading word and
 * `fps / charsPerSecond` per character after that.
 */
export const typingSchedule = (
  text: string,
  {
    delay = DELAY,
    wordsAtOnce = WORDS_AT_ONCE,
    wordBeat = WORD_BEAT,
    charsPerSecond = 30 / CHAR_BEAT,
    fps = 30,
  }: TypingOptions = {},
): number[] => {
  const chars = Array.from(text);
  const beat = fps / Math.max(0.1, charsPerSecond);
  const keys: number[] = [];
  let t = 0;
  let i = 0;
  // ceil with a hair of slack so 1.8 · 5 = 9.000000001 still lands on 9.
  const at = (x: number) => delay + Math.ceil(x - 1e-6);
  for (let w = 0; w < wordsAtOnce && i < chars.length; w++) {
    // A word is its letters plus the spaces after it.
    let j = i;
    while (j < chars.length && chars[j] !== " ") j++;
    while (j < chars.length && chars[j] === " ") j++;
    for (; i < j; i++) keys.push(at(t));
    t += wordBeat;
  }
  for (let k = 0; i < chars.length; i++, k++) keys.push(at(t + k * beat));
  return keys;
};

/** How many characters are on screen at `frame`. */
export const typedAt = (keys: readonly number[], frame: number) => {
  let n = 0;
  while (n < keys.length && (keys[n] ?? Infinity) <= frame) n++;
  return n;
};

/** Caret on: solid while typing, then blinking from the last key; hidden before the first. */
export const caretOn = (
  keys: readonly number[],
  frame: number,
  blink = BLINK,
) => {
  const n = typedAt(keys, frame);
  if (n === 0) return false;
  const since = frame - (keys[n - 1] ?? 0);
  return since % blink < blink / 2;
};

// --- Camera -------------------------------------------------------------------

const smax = (a: number, b: number, k = 8) => {
  const m = Math.max(a, b);
  return m + k * Math.log(Math.exp((a - m) / k) + Math.exp((b - m) / k));
};

export interface CameraInput {
  frame: number;
  keys: readonly number[];
  /** World x of the caret after `n` characters, n = 0..keys.length. */
  caretX: readonly number[];
  pillWidth: number;
  /** Frame half-width and full width, in world px at zoom 1. */
  halfW: number;
  duration: number;
  wordsAtOnce: number;
  zoom: number;
}

/** World x at the frame's centre, and the zoom. */
export const camera = ({
  frame,
  keys,
  caretX,
  pillWidth,
  halfW,
  duration,
  wordsAtOnce,
  zoom,
}: CameraInput) => {
  const first = keys[0] ?? DELAY;
  const last = keys[keys.length - 1] ?? first;
  const fullW = 2 * halfW;
  // Zoom: a gentle push-in that settles, then the pull-back over the close.
  const push = interpolate(frame, [0, PUSH.frames], [PUSH.from, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.quad),
  });
  const p0 = duration - 1 - PULL.frames;
  const pull =
    frame <= p0
      ? 1
      : interpolate(
          frame,
          [p0, p0 + PULL.frames * 0.45, duration - 1],
          [1, PULL.peak, PULL.to],
          { easing: Easing.inOut(Easing.sin) },
        );
  const z = zoom * push * pull;
  // Framings: the left end in view, then the right end in view.
  const startX = halfW - START_LEFT;
  const endX = pillWidth - (halfW - (fullW * (1280 - END_RIGHT)) / 1280);
  // The nudge as the last whole word lands (or the first key, if none land whole).
  const nudgeAt =
    keys[Math.max(0, Math.min(wordsAtOnce, keys.length) - 1)] ?? first;
  const nudge =
    NUDGE.dist *
    interpolate(frame, [nudgeAt, nudgeAt + NUDGE.frames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
  const charsFrom =
    keys[Math.min(keysInWords(keys, wordsAtOnce), keys.length - 1)] ?? first;
  const g0 = charsFrom - PAN.lead;
  const g1 = Math.max(g0 + 1, last + PAN.tail);
  const glide = interpolate(frame, [g0, g1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(...PAN.bezier),
  });
  const scripted =
    startX + nudge + Math.max(0, endX - startX - NUDGE.dist) * glide;
  // Never let the caret run off the right: follow it once it passes the limit.
  const caret = caretGlide(keys, caretX, frame);
  const follow = caret - (fullW * CARET_LIMIT - halfW) / z;
  return { x: smax(scripted, follow), z, caret };
};

/** Characters that land as whole words. */
const keysInWords = (keys: readonly number[], words: number) => {
  let n = 0;
  let w = 0;
  while (n < keys.length && w < words) {
    const f = keys[n];
    while (n < keys.length && keys[n] === f) n++;
    w++;
  }
  return n;
};

/** The caret's world x, eased between keys so a camera that follows it glides. */
const caretGlide = (
  keys: readonly number[],
  caretX: readonly number[],
  frame: number,
) => {
  const n = typedAt(keys, frame);
  const from = caretX[n] ?? 0;
  const next = keys[n];
  if (next === undefined) return from;
  const prev = n > 0 ? (keys[n - 1] ?? 0) : next - 1;
  const t = Math.min(1, Math.max(0, (frame - prev) / Math.max(1, next - prev)));
  return from + ((caretX[n + 1] ?? from) - from) * t;
};

// --- Text measuring -------------------------------------------------------------

let ctx: CanvasRenderingContext2D | null = null;
const measure = (
  text: string,
  font: string,
  size: number,
  tracking: number,
) => {
  if (typeof document === "undefined") return text.length * size * 0.5;
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size * 0.5;
  ctx.font = `400 ${size}px ${font}`;
  ctx.letterSpacing = `${tracking * size}px`;
  return ctx.measureText(text).width;
};

// --- Component ------------------------------------------------------------------

export interface PromptCloseupProps {
  /** Grey text before anything is typed. */
  placeholder?: string;
  /** The prompt that types in. Any length — the pill grows and the camera follows. */
  prompt?: string;
  /** Keys per second once typing goes character by character. */
  typingSpeed?: number;
  /** Leading words that land whole (autocomplete-fast) before key-by-key typing. */
  wordsAtOnce?: number;
  /** Frames between those whole words. */
  wordBeat?: number;
  /** Frame of the first key; the composer holds on its placeholder until then. */
  startDelay?: number;
  /** Frames held after the last key (the caret blinks off, the camera pulls back). */
  endHold?: number;
  /** Explicit frame per character, overriding the generated rhythm. */
  keystrokes?: number[];
  /** How close the camera sits; 1 = the reference close-up. */
  zoom?: number;
  /** Pull back over the last frames, as the reference does into its next shot. */
  pullBack?: boolean;
  showPlus?: boolean;
  showMic?: boolean;
  /** Send button: a solid disc with a knocked-out arrow, or an outline. */
  sendStyle?: "solid" | "outline";
  sendColor?: string;
  caretColor?: string;
  textColor?: string;
  placeholderColor?: string;
  background?: string;
  fontFamily?: string;
  /** Font weight of the prompt and placeholder. */
  fontWeight?: number;
  /** Geometry overrides, in world px (see `LAYOUT`). */
  layout?: Partial<Layout>;
  /** Light-mode paint overrides (see `PAINT`): page, pill, border, disc, plus, mic, arrow… */
  paint?: Partial<typeof PAINT>;
  /** Drop shadow opacity under the pill; 0 = hairline only. */
  shadow?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
  /** FIT-ONLY: per-frame [x, z, cy] camera table. */
  __cam?: number[][];
}

/** Frames the shot needs for a prompt: up to the last key plus the hold. */
export const promptCloseupDuration = (
  prompt = DEFAULT_PROMPT,
  opts: TypingOptions & { endHold?: number; keystrokes?: number[] } = {},
) => {
  const keys = opts.keystrokes ?? typingSchedule(prompt, opts);
  return (
    (keys[keys.length - 1] ?? opts.delay ?? DELAY) +
    (opts.endHold ?? END_HOLD) +
    1
  );
};

export const DEFAULT_PROMPT = "Make a video of my trip";
export const DEFAULT_PLACEHOLDER = "Message snapcn";

export const PromptCloseup = ({
  placeholder = DEFAULT_PLACEHOLDER,
  prompt = DEFAULT_PROMPT,
  typingSpeed = 30 / CHAR_BEAT,
  wordsAtOnce = WORDS_AT_ONCE,
  wordBeat = WORD_BEAT,
  startDelay = DELAY,
  endHold = END_HOLD,
  keystrokes,
  zoom = 1,
  pullBack = true,
  showPlus = true,
  showMic = true,
  sendStyle = "solid",
  sendColor,
  caretColor,
  textColor,
  placeholderColor,
  background,
  fontFamily,
  fontWeight = 400,
  layout,
  paint,
  shadow = SHADOW_ALPHA,
  theme,
  mode,
  __cam,
}: PromptCloseupProps) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps, durationInFrames } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const dark = mode === "dark";
  const L = { ...LAYOUT, ...layout };
  const face = resolveFont(fontFamily) ?? GEIST;

  const [handle] = useState(() => delayRender("prompt-closeup fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([geistDone(), document.fonts.ready])
      .catch(() => undefined)
      .then(() => {
        setReady(true);
        continueRender(handle);
      });
  }, [handle]);

  const chars = useMemo(() => Array.from(prompt), [prompt]);
  const keys = useMemo(
    () =>
      keystrokes?.slice(0, chars.length) ??
      typingSchedule(prompt, {
        delay: startDelay,
        wordsAtOnce,
        wordBeat,
        charsPerSecond: typingSpeed,
        fps,
      }),
    [
      keystrokes,
      chars.length,
      prompt,
      startDelay,
      wordsAtOnce,
      wordBeat,
      typingSpeed,
      fps,
    ],
  );
  // Prefix widths (world px): the caret after n characters.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure once the font has loaded (`ready`).
  const prefix = useMemo(
    () =>
      chars
        .map((_, n) =>
          measure(chars.slice(0, n).join(""), face, L.fontSize, L.tracking),
        )
        .concat(measure(prompt, face, L.fontSize, L.tracking)),
    [chars, prompt, face, L.fontSize, L.tracking, ready],
  );
  const textEnd = L.textX + (prefix[prefix.length - 1] ?? 0);
  const pillW = Math.max(L.minWidth, textEnd + L.tail);
  const caretX = prefix.map((w) => L.textX + w + L.caretGap + L.caretW / 2);

  const u = H / 720;
  const halfW = W / 2 / u;
  const last = keys[keys.length - 1] ?? startDelay;
  const duration = Math.max(durationInFrames, 1);
  const cam0 = camera({
    frame,
    keys,
    caretX,
    pillWidth: pillW,
    halfW,
    duration: pullBack ? Math.min(duration, last + endHold + 1) : Infinity,
    wordsAtOnce,
    zoom,
  });
  const ov = __cam?.[frame];
  const cam = ov ? { x: ov[0] ?? 0, z: ov[1] ?? 1 } : cam0;
  const k = cam.z * u;
  const cy = ov?.[2] ?? (CENTRE_Y / 720) * H;
  const camT = `translate(${W / 2} ${cy}) scale(${k}) translate(${-cam.x} 0)`;

  // Paint: the reference in light mode; the theme in dark (or when it is overridden).
  const P = dark
    ? {
        page: t.background,
        pill: t.card,
        border: t.border,
        disc: mixOklch(t.card, t.foreground, 0.08),
        plus: mixOklch(t.foreground, t.card, 0.25),
        text: t.foreground,
        placeholder: t.mutedForeground,
        mic: t.mutedForeground,
        send: t.foreground,
        arrow: t.background,
      }
    : { ...PAINT, ...pick(theme), ...paint };
  const ink = textColor ?? P.text;
  const send = sendColor ?? P.send;

  const n = typedAt(keys, frame);
  const typed = chars.slice(0, n).join("");
  const showCaret = caretOn(keys, frame, Math.round(fps));
  const R = L.height / 2;
  const plusR = L.plusLen / 2 - L.plusStroke / 2;
  const sendX = pillW - L.sendFromRight;
  const micX = pillW - L.micFromRight;

  // Sub-pixel baseline: paint the line on the two device rows around its true
  // baseline and add them by the fraction between (two copies, plus-lighter).
  const dev = cy + k * L.baseline;
  const row = Math.floor(dev);
  const fr = dev - row;
  const line = (text: string, fill: string) => (
    <g style={{ isolation: "isolate" }}>
      {[
        { r: row, w: 1 - fr },
        { r: row + 1, w: fr },
      ].map(({ r, w }) =>
        w > 0.002 ? (
          <text
            key={r}
            x={L.textX}
            y={L.baseline + (r + 1e-3 - dev) / k}
            fill={fill}
            style={{
              fontFamily: face,
              fontSize: L.fontSize,
              fontWeight,
              letterSpacing: `${L.tracking}em`,
              textRendering: "geometricPrecision",
              whiteSpace: "pre",
              opacity: w,
              mixBlendMode: "plus-lighter",
            }}
          >
            {text}
          </text>
        ) : null,
      )}
    </g>
  );

  return (
    <AbsoluteFill style={{ background: background ?? P.page }}>
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          <filter id="pc-shadow" x="-50%" y="-100%" width="200%" height="300%">
            <feGaussianBlur stdDeviation={L.shadowSigma} />
          </filter>
          <filter id="pc-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={L.discSoft} />
          </filter>
        </defs>
        <g transform={camT}>
          {shadow > 0 ? (
            <rect
              x={-L.shadowSpread}
              y={-R + L.shadowY - L.shadowSpread}
              width={pillW + 2 * L.shadowSpread}
              height={L.height + 2 * L.shadowSpread}
              rx={R + L.shadowSpread}
              fill={dark ? "#000" : "#000"}
              opacity={dark ? Math.min(1, shadow * 4) : shadow}
              filter="url(#pc-shadow)"
            />
          ) : null}
          <rect
            x={L.border / 2}
            y={-R + L.border / 2}
            width={pillW - L.border}
            height={L.height - L.border}
            rx={R - L.border / 2}
            fill={P.pill}
            stroke={P.border}
            strokeWidth={L.border}
          />
          {showPlus ? (
            <g>
              <circle
                cx={L.discX}
                cy={0}
                r={L.discR}
                fill={P.disc}
                filter={L.discSoft > 0 ? "url(#pc-soft)" : undefined}
              />
              <path
                d={`M${L.discX - plusR} 0H${L.discX + plusR}M${L.discX} ${-plusR}V${plusR}`}
                stroke={P.plus}
                strokeWidth={L.plusStroke}
                strokeLinecap="round"
                fill="none"
              />
            </g>
          ) : null}
          {n === 0
            ? line(placeholder, placeholderColor ?? P.placeholder)
            : line(typed, ink)}
          {showCaret ? (
            <rect
              x={(caretX[n] ?? 0) - L.caretW / 2}
              y={L.caretTop}
              width={L.caretW}
              height={L.caretBottom - L.caretTop}
              fill={caretColor ?? ink}
            />
          ) : null}
          {showMic ? <Mic x={micX} s={L.micScale} fill={P.mic} /> : null}
          <g>
            <circle
              cx={sendX}
              cy={0}
              r={
                sendStyle === "outline" ? L.sendR - L.arrowStroke / 4 : L.sendR
              }
              fill={sendStyle === "outline" ? "none" : send}
              stroke={sendStyle === "outline" ? send : "none"}
              strokeWidth={L.arrowStroke / 2}
            />
            <path
              d={`M${sendX} ${L.arrowH}V${-L.arrowH}M${sendX - L.arrowW} ${-L.arrowH + L.arrowDrop}L${sendX} ${-L.arrowH}L${sendX + L.arrowW} ${-L.arrowH + L.arrowDrop}`}
              stroke={sendStyle === "outline" ? send : P.arrow}
              strokeWidth={L.arrowStroke}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** Light-mode tokens a caller overrode explicitly. */
const pick = (theme?: Partial<SnapCnTheme>) => ({
  ...(theme?.background ? { page: theme.background } : null),
  ...(theme?.card ? { pill: theme.card } : null),
  ...(theme?.border ? { border: theme.border } : null),
  ...(theme?.foreground
    ? { text: theme.foreground, send: theme.foreground }
    : null),
  ...(theme?.mutedForeground
    ? { placeholder: theme.mutedForeground, mic: theme.mutedForeground }
    : null),
});

/** The microphone glyph (filled capsule, cradle, stem), centred on x, on the centre line. */
const Mic = ({ x, s, fill }: { x: number; s: number; fill: string }) => (
  <g transform={`translate(${x} 0) scale(${s})`}>
    <rect x={-12} y={-40.6} width={24} height={48} rx={12} fill={fill} />
    <path
      d="M-27.5 -9A27.5 27.5 0 0 0 27.5 -9"
      stroke={fill}
      strokeWidth={6}
      strokeLinecap="round"
      fill="none"
    />
    <path d="M0 21V40" stroke={fill} strokeWidth={7} strokeLinecap="round" />
  </g>
);

export default PromptCloseup;
