"use client";

import { loadFont } from "@remotion/google-fonts/Geist";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  getRemotionEnvironment,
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
  withAlpha,
} from "@/lib/snap-cn-ui";
import {
  type Bezier,
  BUTTON,
  CARD,
  CARD_RISE,
  DURATION,
  EXIT,
  LAYOUT,
  MARK,
  MARK_RISE,
  MARK_SLIDE,
  type Move,
  PAGE,
  PRESS,
  SCROLL,
  SCROLL_BY,
  SCROLL_FROM,
  SHADOW,
  SLIDE,
  TILE,
  TITLE,
  TYPE,
} from "./data";

const { fontFamily: GEIST, waitUntilDone: geistReady } = loadFont("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

// --- The stage ---------------------------------------------------------------
//
// Measured off a 1280x720 film in its own pixels ("ref px"), multiplied out to
// the composition's pixels (`u`) before anything is laid out. Everything that
// moves, moves by `transform`.

const REF_W = 1280;
const REF_H = 720;
const REF_FPS = 30;
/** The mark may sit no closer than this to the top of the frame on frame 0. */
const TOP_MARGIN = 24;

const DEFAULT_PREVIEW =
  "https://media.snapcn.dev/demos/showcase/stock-906.webp";

export interface ChatPublishProps {
  /** The assistant's reply. `\n` breaks a line; long lines wrap. */
  message?: string;
  /** The assistant's mark as an image URL. Empty means the snapcn mark. */
  markSrc?: string;
  /** Or any node, drawn in the mark's box; wins over `markSrc`. `null` draws none. */
  mark?: ReactNode;
  /** Colour of the default (snapcn) mark. */
  markColor?: string;
  /** The card's title, beside its icon. */
  title?: string;
  /** The card's icon as a node. Defaults to a globe. */
  icon?: ReactNode;
  /** Or as an image URL. */
  iconSrc?: string;
  /** The button's label. */
  buttonLabel?: string;
  /** Whether the button is pressed. */
  press?: boolean;
  /** Frame the button goes down; the exit leaves on it. */
  pressAt?: number;
  /** Frames the button is held down. */
  pressHold?: number;
  /** What the card previews: an image URL or any node. */
  preview?: ReactNode;
  /** `"video"` dresses an image preview as a paused video; `"none"` shows it bare. */
  previewChrome?: "video" | "none";
  /** How far the conversation scrolls to bring the card up, in px at 720p. */
  scroll?: number;
  /** After the press the page keeps scrolling, up and out of frame. */
  exit?: boolean;
  /** Playback rate: 2 plays the whole scene in half the frames. */
  speed?: number;
  /** Page gradient, top to bottom. Light mode defaults to the fitted page. */
  pageColors?: [string, string];
  /** Message and title ink. Defaults to the theme's foreground. */
  inkColor?: string;
  /** CSS box-shadows; `"none"` for a flat surface. Light mode defaults to the fitted ones. */
  bubbleShadow?: string;
  cardShadow?: string;
  /** A label from `fonts.ts` or a CSS family you have loaded. Defaults to Geist. */
  fontFamily?: string;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

// --- motion helpers ------------------------------------------------------------

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (b: Bezier) => Easing.bezier(b[0], b[1], b[2], b[3]);

/** How much of a fitted move is still to go at frame `f`, in ref px. */
export const remaining = (m: Move, f: number, from = m.from) =>
  m.by * (1 - ease(m.ease)(clamp01((f - from) / m.frames)));

/** How far a fitted move has gone at frame `f`, in ref px. */
export const travelled = (m: Move, f: number, from = m.from) =>
  m.by * ease(m.ease)(clamp01((f - from) / m.frames));

/**
 * A measured per-frame table at a fractional frame, Catmull-Rom between
 * samples (so a slowed-down clock still moves smoothly), holding both ends.
 */
export const sample = (t: readonly number[], at: number) => {
  const n = t.length - 1;
  const x = Math.max(0, Math.min(at, n));
  if (x === n) return t[n] ?? 0;
  const i = Math.floor(x);
  const s = x - i;
  const p0 = t[Math.max(0, i - 1)] ?? 0;
  const p1 = t[i] ?? 0;
  const p2 = t[i + 1] ?? p1;
  const p3 = t[Math.min(n, i + 2)] ?? p2;
  return (
    p1 +
    0.5 *
      s *
      (p2 -
        p0 +
        s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)))
  );
};

/** Scroll progress, 0 to 1. */
export const scrollProgress = (f: number) => sample(SCROLL, f - SCROLL_FROM);

/** Button scale at frame `f` for a press at `at` held `hold` frames. */
export const pressScale = (f: number, at: number, hold: number) => {
  const down = ease(PRESS.in.ease)(clamp01((f - at) / PRESS.in.frames));
  const up = ease(PRESS.out.ease)(clamp01((f - at - hold) / PRESS.out.frames));
  return 1 - (1 - PRESS.depth) * (down - up * down);
};

/** Whether the pressed fill shows at frame `f`. */
export const pressedFill = (f: number, at: number, hold: number) =>
  f >= at + PRESS.flip && f < at + hold + PRESS.flip;

/** The scene's length in frames at 30fps for a press at `pressAt`. */
export const chatPublishDuration = (pressAt: number = PRESS.at, speed = 1) =>
  Math.ceil((Math.max(DURATION, pressAt + DURATION - PRESS.at) - 1e-9) / speed);

/** Straight sRGB lerp — the ref's pressed state is a CSS state, not an oklch tween. */
function mixRgb(a: string, b: string, t: number) {
  const x = parseColor(a);
  const y = parseColor(b);
  return toCss({
    mode: "rgb",
    r: x.r + (y.r - x.r) * t,
    g: x.g + (y.g - x.g) * t,
    b: x.b + (y.b - x.b) * t,
    alpha: 1,
  });
}

/**
 * A layer that can sit — and move — a fraction of a pixel.
 *
 * Chrome rounds a glyph run's baseline to a whole device pixel however it is
 * transformed, so text riding a slow scroll would climb in 1px jumps while its
 * bubble glides. The layer is painted twice, one pixel apart, each copy on a
 * whole pixel, cross-faded by the fraction between; `plus-lighter` sums the
 * two copies' coverage, so the result is exactly the in-between raster.
 */
function Rows({ y, children }: { y: number; children: ReactNode }) {
  const lo = Math.floor(y);
  const f = y - lo;
  const copy = (dy: number, w: number): CSSProperties => ({
    position: "absolute",
    inset: 0,
    transform: `translateY(${lo + dy}px)`,
    opacity: w,
    mixBlendMode: "plus-lighter",
  });
  return (
    <AbsoluteFill style={{ isolation: "isolate" }}>
      <div style={copy(0, 1 - f)}>{children}</div>
      <div style={copy(1, f)}>{children}</div>
    </AbsoluteFill>
  );
}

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

/** The film's globe: a full-bleed circle, one elliptical meridian, the equator. */
function Globe({ color }: { color: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      style={{ display: "block", width: "100%", height: "100%" }}
      fill="none"
      stroke={color}
      strokeWidth={1.73}
    >
      <circle cx="12" cy="12" r="11.14" />
      <ellipse cx="12" cy="12" rx="4.75" ry="11.14" />
      <path d="M0.86 12h22.28" />
    </svg>
  );
}

/** A still dressed as a paused video: a play disc and a scrub bar. */
function VideoChrome({ u, accent }: { u: number; accent: string }) {
  const disc = 92 * u;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0) 62%, rgba(0,0,0,0.38) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: disc,
          height: disc,
          marginLeft: -disc / 2,
          marginTop: -disc / 2,
          borderRadius: "50%",
          background: "rgba(255,255,255,0.92)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          style={{
            width: disc * 0.42,
            height: disc * 0.42,
            marginLeft: disc * 0.05,
          }}
        >
          <path d="M7 4.5v15l12.5-7.5z" fill="#141414" />
        </svg>
      </div>
      <div
        style={{
          position: "absolute",
          left: 28 * u,
          right: 28 * u,
          bottom: 26 * u,
          height: 6 * u,
          borderRadius: 3 * u,
          background: "rgba(255,255,255,0.35)",
          overflow: "hidden",
        }}
      >
        <div style={{ width: "38%", height: "100%", background: accent }} />
      </div>
    </AbsoluteFill>
  );
}

/**
 * The assistant's reply lands, the conversation scrolls up, and a card rises
 * under it carrying what was built — a preview in a bordered frame and a
 * Publish button, which is pressed before the page leaves on up.
 */
export function ChatPublish({
  message = "Your trip video is built.\nPublish it when you’re ready.",
  markSrc,
  mark,
  markColor = "#1d6bff",
  title = "Videos",
  icon,
  iconSrc,
  buttonLabel = "Publish",
  press = true,
  pressAt = PRESS.at,
  pressHold = PRESS.hold,
  preview = DEFAULT_PREVIEW,
  previewChrome = "video",
  scroll = SCROLL_BY,
  exit = true,
  speed = 1,
  pageColors,
  inkColor,
  bubbleShadow,
  cardShadow,
  fontFamily = "Default",
  theme,
  mode = "light",
}: ChatPublishProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const f = (frame * speed * REF_FPS) / fps;
  const t = useSnapCnTheme(theme, mode);
  const face = resolveFont(fontFamily) ?? GEIST;
  const dark = mode === "dark";
  const rendering = getRemotionEnvironment().isRendering;

  const u = Math.min(width / REF_W, height / REF_H);
  const ox = (width - REF_W * u) / 2;
  const oy = (height - REF_H * u) / 2;

  // --- paint ------------------------------------------------------------------
  const ink = inkColor ?? t.foreground;
  const [pageTop, pageBottom] =
    pageColors ??
    (dark
      ? [mixOklch(t.background, t.card, 0.5), t.background]
      : theme?.background
        ? [t.background, mixOklch(t.background, t.foreground, 0.03)]
        : [PAGE.top, PAGE.bottom]);
  const hairline = dark ? t.border : mixOklch(t.border, t.card, 0.45);
  const softShadow = (y: number, blur: number, a: number) =>
    `0 ${y * u}px ${blur * u}px ${withAlpha("#000000", a)}`;
  const fitted = dark
    ? "none"
    : softShadow(SHADOW.y, SHADOW.blur, SHADOW.alpha);
  const bubbleBoxShadow = bubbleShadow ?? fitted;
  const cardBoxShadow = cardShadow ?? fitted;
  const buttonFill = t.foreground;
  const buttonInk = t.background;

  // --- the reply: measured once, scaled down only if it would leave the frame -
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const [handle] = useState(() =>
    delayRender("chat-publish: measuring the reply"),
  );
  const maxBubble =
    (LAYOUT.bubbleBottom + MARK.y - MARK.h / 2 - TOP_MARGIN) * u;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the copy or type changes
  useLayoutEffect(() => {
    let live = true;
    Promise.all([geistReady(), document.fonts.ready]).then(() => {
      if (!live) return;
      const h = bubbleRef.current?.offsetHeight ?? 0;
      setFit(h > maxBubble ? maxBubble / h : 1);
    });
    return () => {
      live = false;
    };
  }, [message, face, maxBubble]);
  useEffect(() => {
    if (fit !== null) continueRender(handle);
  }, [fit, handle]);

  // --- motion -----------------------------------------------------------------
  const slide = remaining(SLIDE, f);
  const markSlide = remaining(MARK_SLIDE, f) - slide;
  const markRise = remaining(MARK_RISE, f);
  const exitAt = pressAt + EXIT.from;
  const pageY =
    -scroll * scrollProgress(f) - (exit ? travelled(EXIT, f, exitAt) : 0);
  const cardY = pageY + remaining(CARD_RISE, f);
  const scale = press ? pressScale(f, pressAt, pressHold) : 1;
  const pressed = press && pressedFill(f, pressAt, pressHold);

  const colX = ox + (LAYOUT.colX + slide) * u;
  const type = (
    size: number,
    weight: number,
    tracking: number,
  ): CSSProperties => ({
    fontFamily: face,
    fontWeight: weight,
    fontSize: size * u,
    letterSpacing: `${tracking}em`,
    textRendering: "geometricPrecision",
    color: ink,
    whiteSpace: "nowrap",
  });

  const markNode =
    mark !== undefined ? (
      mark
    ) : markSrc ? (
      <Img
        src={markSrc}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          maxWidth: "none",
        }}
      />
    ) : (
      <SnapcnMark fill={markColor} />
    );

  const iconNode =
    icon ??
    (iconSrc ? (
      <Img
        src={iconSrc}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          maxWidth: "none",
        }}
      />
    ) : (
      <Globe color={ink} />
    ));

  const previewNode =
    typeof preview === "string" ? (
      <Img
        src={preview}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          maxWidth: "none",
        }}
      />
    ) : (
      preview
    );

  const bubble = (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate(${colX}px, ${oy + LAYOUT.bubbleBottom * u}px)`,
      }}
    >
      <div
        ref={bubbleRef}
        style={{
          position: "absolute",
          left: 0,
          bottom: 0,
          maxWidth: CARD.w * u,
          // letter-spacing also trails the last glyph; hand it back on the right
          padding: `${TYPE.padTop * u}px ${(TYPE.padX - TYPE.tracking * TYPE.size) * u}px ${TYPE.padBottom * u}px ${TYPE.padX * u}px`,
          borderRadius: LAYOUT.bubbleRadius * u,
          background: t.card,
          boxShadow: bubbleBoxShadow,
          border: dark ? `${u}px solid ${t.border}` : undefined,
          boxSizing: "border-box",
          transform: fit !== null && fit < 1 ? `scale(${fit})` : undefined,
          transformOrigin: "0% 100%",
        }}
      >
        <div
          style={{
            ...type(TYPE.size, TYPE.weight, TYPE.tracking),
            wordSpacing: TYPE.wordSpacing * u,
            lineHeight: `${TYPE.line * u}px`,
            whiteSpace: "pre-line",
            overflowWrap: "break-word",
            width: "max-content",
            maxWidth: (CARD.w - 2 * TYPE.padX) * u,
          }}
        >
          {message}
        </div>
        {markNode ? (
          <div
            style={{
              position: "absolute",
              left: (MARK.x - MARK.w / 2) * u,
              top: (MARK.y - MARK.h / 2) * u,
              width: MARK.w * u,
              height: MARK.h * u,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `translate(${markSlide * u}px, ${markRise * u}px)`,
            }}
          >
            {markNode}
          </div>
        ) : null}
      </div>
    </div>
  );

  const card = (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: CARD.w * u,
        height:
          (2 * CARD.border +
            2 * CARD.padTop +
            CARD.row +
            CARD.rowGap +
            CARD.frame) *
          u,
        transform: `translate(${colX + CARD.x * u}px, ${oy + (LAYOUT.bubbleBottom + LAYOUT.gap) * u}px)`,
        boxSizing: "border-box",
        padding: `${CARD.padTop * u}px ${CARD.padX * u}px`,
        borderRadius: CARD.radius * u,
        border: `${CARD.border * u}px solid ${hairline}`,
        background: t.card,
        boxShadow: cardBoxShadow,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: CARD.row * u,
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: TILE.size * u,
            height: TILE.size * u,
            boxSizing: "border-box",
            borderRadius: TILE.radius * u,
            border: `${TILE.border * u}px solid ${t.border}`,
            background: mixOklch(t.card, t.foreground, 0.055),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <div style={{ width: TILE.icon * u, height: TILE.icon * u }}>
            {iconNode}
          </div>
        </div>
        <div
          style={{
            ...type(TITLE.size, TITLE.weight, TITLE.tracking),
            marginLeft: TITLE.gap * u,
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {title}
        </div>
        <div
          style={{
            height: CARD.row * u,
            marginRight: BUTTON.right * u,
            padding: `0 ${BUTTON.padX * u}px`,
            borderRadius: (CARD.row / 2) * u,
            background: pressed
              ? mixRgb(buttonFill, pageBottom, PRESS.fade)
              : buttonFill,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            transform: `scale(${scale})`,
            ...(rendering ? null : { willChange: "transform" as const }),
          }}
        >
          <span
            style={{
              ...type(BUTTON.label, BUTTON.weight, BUTTON.tracking),
              color: buttonInk,
              transform: `translateY(${BUTTON.labelY * u}px)`,
            }}
          >
            {buttonLabel}
          </span>
        </div>
      </div>
      <div
        style={{
          marginTop: CARD.rowGap * u,
          height: CARD.frame * u,
          flexShrink: 0,
          position: "relative",
          boxSizing: "border-box",
          border: `${CARD.frameBorder * u}px solid ${hairline}`,
          borderRadius: CARD.frameRadius * u,
          overflow: "hidden",
          background: dark ? t.background : t.card,
        }}
      >
        {previewNode}
        {typeof preview === "string" && previewChrome === "video" ? (
          <VideoChrome u={u} accent={t.primary} />
        ) : null}
      </div>
    </div>
  );

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${pageTop} 0%, ${pageBottom} 100%)`,
        overflow: "hidden",
      }}
    >
      <Rows y={cardY * u}>{card}</Rows>
      <Rows y={pageY * u}>{bubble}</Rows>
    </AbsoluteFill>
  );
}

export default ChatPublish;
