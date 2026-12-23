"use client";

import { loadFont } from "@remotion/google-fonts/Inter";
import type { CSSProperties } from "react";
import {
  AbsoluteFill,
  interpolateColors,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  mixOklch,
  parseColor,
  resolveFont,
  type SnapCnTheme,
  useSnapCnTheme,
  withAlpha,
} from "@/lib/snap-cn-ui";

/**
 * Chroma Trail: a line builds word by word, each word sliding two ems into
 * place and dragging a smear of ink behind it. The ink starts orange, splits
 * into yellow (near) and pink (far), and drains into the type as it lands. At
 * the end the line parts in the middle on the same move.
 *
 * Measured off an 884x490 screen recording of a 24fps film. Every word rides
 * one curve, `cubic-bezier(0,0,0,1)` (0.06px RMS over 43 word-frames), cued
 * exactly three source frames apart. The smear is echoes of the word along the
 * path it just took, softened a little: yellow thins out with an echo's age,
 * pink is solid from an inner edge that opens as the word ages out to a fixed
 * lifetime. Yellow is opaque and sits on top, which is why the pink only ever
 * shows past it.
 *
 * All timings are in frames at 30fps and hold at any fps.
 */

const { fontFamily: INTER } = loadFont("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

/** Every tuned number below is in frames of this clock. */
const CLOCK = 30;
/** The curve has already run this much when a word first shows. */
const HEAD = 0.0373;
/** The path a word smears back along starts this long before its cue. */
const OPEN = 0.63;
/** How long the shutter is open, frames: the type's own motion blur. */
const SHUTTER = 0.625;
/** Ink the type is missing on its first frame, and how fast it fills in, frames. */
const INK_GAP = 0.62;
const INK_TAU = 6.1;
/** Near ink: optical depth per frame of echo, and how it thins with the echo's age. */
const NEAR_DEPTH = 8.7;
const NEAR_TAU = 0.62;
const NEAR_POWER = 0.7;
/** Far ink: optical depth per em of travel, its lifetime, its tail feather (em). */
const FAR_DEPTH = 39.6;
const FAR_LIFE = 9;
const FEATHER = 0.64;
/** The far ink's inner edge: lag gained per frame of age, after a wait, up to a cap. */
const FAR_OPEN = 0.76;
const FAR_WAIT = 1.2;
const FAR_INNER = 6.5;
/** The far ink fades once a word is this old, at this rate. */
const FAR_AGE = 14;
const FAR_FADE = 14;
/** How fast both inks cool from `birthColor`, frames. */
const COOL_TAU = 1.56;
/** The inks are softer than the type they come off, em. */
const INK_BLUR = 0.044;
/** How far the inks go to black under light type. */
const DIM = 0.45;
/** Echoes sit this far apart, em: under a stem's width, so they read as one smear. */
const STEP = 0.05;
/** The second half of a parting line leaves this much later, frames. */
const PART_LAG = 1.08;
/** Frames the line takes to fade while it parts. */
export const FADE = 15;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface ChromaTrailProps {
  /** The line. Long copy wraps, and the words keep their order. */
  text?: string;
  /** Ink closest to the word. */
  trailColor?: string;
  /** Ink at the far end of the smear. */
  tailColor?: string;
  /** What the far ink starts as, before it cools to `tailColor`. */
  birthColor?: string;
  /** Type colour. Defaults to the theme foreground. */
  color?: string;
  /** A flat colour, a CSS gradient or "transparent". Defaults to a soft wash of the theme. */
  background?: string;
  /** A family from `fonts.ts`, or a CSS family you have loaded yourself. */
  fontFamily?: string;
  /** Type size, px on a 1280 stage. */
  fontSize?: number;
  fontWeight?: number;
  /** Letter spacing, em. */
  tracking?: number;
  /** Which way the words travel. "right" suits right-to-left scripts. */
  direction?: "left" | "right";
  /** How far a word slides, em. */
  distance?: number;
  /** Length of the smear. 0 is none, 2 is twice as long. */
  trail?: number;
  /** Frames before the first word. */
  delay?: number;
  /** Frames between words. */
  stagger?: number;
  /** Frames one word takes to land. */
  settle?: number;
  /** Frames from the last word's cue to the exit. */
  hold?: number;
  /** "part" splits the line down the middle, "slide" sends it on word by word. */
  exit?: "part" | "slide" | "none";
  /** Playback rate: 2 plays the whole scene in half the frames. */
  speed?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

/** `cubic-bezier(0,0,0,1)` in closed form: x = s³, y = 3s² - 2s³. */
export const glide = (x: number) => {
  const t = clamp01(x);
  return 3 * Math.cbrt(t) ** 2 - 2 * t;
};

export interface WordMove {
  /** Frames one word takes to land. */
  settle: number;
  /** Slide in and out, em. Signed: negative travels left. */
  from: number;
  to: number;
  /** The word's own frame at which it leaves. */
  leaveAt: number;
}

/** Where a word is `age` frames after its cue, em from its place in the line. */
export const offsetAt = (age: number, m: WordMove) =>
  m.from * (1 - glide(Math.max(age, -OPEN) / m.settle + HEAD)) +
  m.to * glide((age - m.leaveAt) / m.settle + HEAD);

export interface Echo {
  /** Offset from the word's place, em. */
  x: number;
  near: number;
  far: number;
}

/**
 * The smear at `age`: opacities for copies of the word laid back along its path.
 * Stacked copies of one colour multiply out to the depth they were given, so
 * the look does not depend on how many there are.
 */
export const echoesAt = (age: number, m: WordMove, trail: number): Echo[] => {
  const echoes: Echo[] = [];
  if (trail <= 0) return echoes;
  // Leaving restarts the ink: it is a fresh move with a fresh smear.
  const leaving = age - m.leaveAt + HEAD * m.settle > 0;
  const young = leaving ? age - m.leaveAt : age;
  // The path is only as old as the move: before it the word stood still, and an
  // echo of that is a ghost, not a smear.
  const life = Math.min(
    FAR_LIFE * trail,
    young + (leaving ? HEAD * m.settle : OPEN),
  );
  const inner = Math.min(
    Math.max(0, FAR_OPEN * (young - FAR_WAIT * trail)),
    FAR_INNER * trail,
  );
  const end = offsetAt(age - life, m);
  const dt = 1 / 64;
  const fade = Math.exp(-Math.max(0, young - FAR_AGE) / FAR_FADE);
  let near = 0;
  let far = 0;
  let run = 0;
  let start = offsetAt(age, m);
  let x = start;
  for (let lag = 0; lag < life; lag += dt) {
    const next = offsetAt(age - Math.min(lag + dt, life), m);
    const dx = Math.abs(next - x);
    near +=
      (NEAR_DEPTH / trail) *
      Math.exp(-((lag / (NEAR_TAU * trail)) ** NEAR_POWER)) *
      dt;
    if (lag >= inner)
      far += FAR_DEPTH * clamp01(Math.abs(end - next) / FEATHER) * dx;
    run += dx;
    x = next;
    if (run >= STEP || lag + dt >= life) {
      // A word at rest has nowhere to smear to.
      if (run > 0.004)
        echoes.push({
          x: (start + x) / 2,
          near: 1 - Math.exp(-near),
          far: fade * (1 - Math.exp(-far)),
        });
      near = 0;
      far = 0;
      run = 0;
      start = x;
    }
  }
  return echoes;
};

/** Offsets of the copies that average out to the type's motion blur, em. */
export const shutterAt = (age: number, m: WordMove) => {
  const a = offsetAt(age - SHUTTER / 2, m);
  const b = offsetAt(age + SHUTTER / 2, m);
  const n = Math.min(12, Math.max(1, Math.round(Math.abs(b - a) / 0.03)));
  return Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
};

/** Frame each word is cued on, and the frame the line leaves on. */
export const schedule = (
  count: number,
  delay: number,
  stagger: number,
  hold: number,
) => {
  const cues = Array.from({ length: count }, (_, i) => delay + i * stagger);
  return { cues, leave: (cues[count - 1] ?? delay) + hold };
};

const COPY: CSSProperties = {
  position: "absolute",
  left: 0,
  top: 0,
  whiteSpace: "pre",
};

export const ChromaTrail = ({
  text = "Make videos with code",
  trailColor = "#fbff5a",
  tailColor = "#fbbeef",
  birthColor = "#fbb287",
  color,
  background,
  fontFamily,
  fontSize = 45,
  fontWeight = 460,
  tracking = -0.0375,
  direction = "left",
  distance = 2,
  trail = 1,
  delay = 6,
  stagger = 3.75,
  settle = 24,
  hold = 48,
  exit = "part",
  speed = 1,
  theme,
  mode,
}: ChromaTrailProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const f = (frame / fps) * CLOCK * speed;

  // The wash is the theme's own page: card in the middle, a breath of ink at the edges.
  const shade = (by: number) =>
    interpolateColors(by, [0, 1], [t.background, t.foreground]);
  const wash = `radial-gradient(ellipse 36% 46% at 13% 104%, ${shade(0.035)}, transparent), radial-gradient(ellipse 78% 62% at 60% 48%, ${t.card} 28%, ${shade(0.02)})`;

  // Light type needs dark ink under it to stay readable.
  const type = color ?? t.foreground;
  const { r, g, b } = parseColor(type);
  const pale = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
  const [near, far, birth] = [trailColor, tailColor, birthColor].map((c) =>
    pale ? mixOklch(c, "#000000", DIM) : c,
  ) as [string, string, string];

  const words = text.split(/\s+/).filter(Boolean);
  const { cues, leave } = schedule(words.length, delay, stagger, hold);
  const away = direction === "left" ? -1 : 1;

  return (
    <AbsoluteFill
      style={{
        background: background ?? wash,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        dir="auto"
        style={{
          isolation: "isolate",
          maxWidth: "86%",
          textAlign: "center",
          textWrap: "balance",
          fontFamily: resolveFont(fontFamily) ?? INTER,
          fontSize: fontSize * Math.min(width / 1280, height / 720),
          fontWeight,
          // Inter's file is variable; this reaches the weights between its named ones.
          fontVariationSettings: `"wght" ${fontWeight}`,
          letterSpacing: `${tracking}em`,
          lineHeight: 1.25,
          textRendering: "geometricPrecision",
          color: type,
        }}
      >
        {words.map((word, i) => {
          const age = f - (cues[i] ?? 0);
          const second = i >= Math.ceil(words.length / 2);
          // Sliding out, the word in front goes first, or the next one runs into it.
          const lead = direction === "left" ? i : words.length - 1 - i;
          const lag =
            exit === "part" ? (second ? PART_LAG : 0) : (lead * stagger) / 2;
          const move: WordMove = {
            settle,
            from: -away * distance,
            to: distance * (exit === "part" ? (second ? 1 : -1) : away),
            leaveAt:
              exit === "none"
                ? Number.POSITIVE_INFINITY
                : leave + lag - (cues[i] ?? 0),
          };
          const gone = clamp01((age - move.leaveAt) / FADE);
          const shown = age > -0.01 && gone < 1;
          const fade = shown ? 1 - gone ** 2 : 0;
          // Straight sRGB: OKLCH greys out halfway between these two.
          const warm = Math.exp(-Math.max(0, age) / COOL_TAU);
          const inks = {
            far: interpolateColors(warm, [0, 1], [far, birth]),
            near: interpolateColors(warm, [0, 1], [near, birth]),
          };
          const echoes = shown ? echoesAt(age, move, trail) : [];
          const blur = shutterAt(age, move);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: words repeat
            <span key={i}>
              <span
                style={{
                  position: "relative",
                  display: "inline-block",
                }}
              >
                {/* The smear is one copy of the word with a shadow per echo, near ink
                    on top. A shadow softens before it stacks, so the ink stays
                    solid in the middle and only its rim is soft. */}
                <span
                  aria-hidden
                  style={{
                    ...COPY,
                    // Under every word, not just its own.
                    zIndex: -1,
                    opacity: fade,
                    color: "transparent",
                    textShadow: (["near", "far"] as const)
                      .flatMap((layer) =>
                        echoes
                          .filter((e) => e[layer] > 0.004)
                          .map(
                            (e) =>
                              `${e.x}em 0 ${INK_BLUR * 2}em ${withAlpha(inks[layer], e[layer])}`,
                          ),
                      )
                      .join(","),
                  }}
                >
                  {word}
                </span>
                {/* The type, last so it sits on its ink. Copies add up inside the
                    isolated box, which makes them an average, i.e. motion blur. */}
                <span
                  style={{
                    display: "inline-block",
                    position: "relative",
                    isolation: "isolate",
                    opacity:
                      fade *
                      (1 - INK_GAP * Math.exp(-Math.max(0, age) / INK_TAU)),
                  }}
                >
                  {blur.map((x, n) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
                      key={n}
                      aria-hidden={n > 0}
                      style={{
                        ...(n > 0 ? COPY : { display: "inline-block" }),
                        opacity: 1 / blur.length,
                        mixBlendMode: "plus-lighter",
                        transform: `translateX(${x}em)`,
                      }}
                    >
                      {word}
                    </span>
                  ))}
                </span>
              </span>
              {i < words.length - 1 ? " " : null}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export default ChromaTrail;
