"use client";

import { loadFont } from "@remotion/google-fonts/Inter";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  getRemotionEnvironment,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  resolveFont,
  type SnapCnTheme,
  useSnapCnTheme,
  withAlpha,
} from "@/lib/snap-cn-ui";

/**
 * MCP Connect: the "we have an MCP server" launch, start to finish. A title
 * splits open and a lockup grows out of the gap, the settings window tips up
 * from below, the camera dives into its first field, the command types itself,
 * and a cursor presses Connect.
 *
 * Every move is measured off an 884x490 recording and fitted with one curve:
 * the window's tilt, rise and zoom to 0.11px, the camera pan to 0.14px, the
 * title to 0.14px, the cursor's path to 0.07px.
 *
 * Distances are px on that 884x490 stage, scaled by `u`. Timings are frames at
 * 30fps and hold at any fps.
 */

const { fontFamily: INTER, waitUntilDone } = loadFont("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

const CLOCK = 30;
const STAGE_H = 490;
/** The narrowest the stage gets before type shrinks: a tall frame fills itself. */
const STAGE_MIN_W = 620;

// --- Curves -----------------------------------------------------------------------

type Move = { at: number; for: number; ease: (t: number) => number };
/** 0 to 1 across a move, held at both ends. */
const along = (k: number, m: Move) =>
  m.ease(Math.min(1, Math.max(0, (k - m.at) / m.for)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (k: number, a: number, b: number) =>
  Math.min(1, Math.max(0, (k - a) / (b - a)));

const SPLIT: Move = {
  at: -0.22,
  for: 29,
  ease: Easing.bezier(0.686, 0.15, 0.165, 0.569),
};
/** The left half travels this far; the right half, three quarters of it. */
const SPLIT_BY = 87.96;
const SPLIT_RIGHT = 0.76;
const ICON: Move = {
  at: 13.18,
  for: 24.43,
  ease: Easing.bezier(0.184, 0.904, 0.89, 1),
};
/** The window's tilt, rise and growth share this one. */
const RISE: Move = {
  at: 37.63,
  for: 21.62,
  ease: Easing.bezier(0.096, 0.077, 0.295, 0.963),
};
const DIVE: Move = {
  at: 51.48,
  for: 9.13,
  ease: Easing.bezier(0.414, 0.001, 1, 0.064),
};
/** The hard cut from the window to its first field. */
const CUT = 61;
const PUSH: Move = {
  at: CUT,
  for: 37.1,
  ease: Easing.bezier(0.007, 0.219, 0.125, 0.99),
};
const TYPE_AT = 73;
/** The recording's last key. Everything after typing hangs off this moment. */
const TYPED_AT = 100;
const PAN: Move = {
  at: 78.93,
  for: 61.92,
  ease: Easing.bezier(0.962, 0, 0.212, 0.984),
};
/** The button trails the field through the pan and closes this much of a gap. */
const TRAIL: Move = {
  at: 106.77,
  for: 22.5,
  ease: Easing.bezier(0.069, 0.507, 0.355, 0.984),
};
const TRAIL_BY = 390.35;
const HAND_X: Move = {
  at: 116,
  for: 16.27,
  ease: Easing.bezier(0.251, 1, 0.613, 0.989),
};
const HAND_Y: Move = {
  at: 114.59,
  for: 21.28,
  ease: Easing.bezier(0.03, 0.11, 0.301, 1),
};
const HAND_TURN: Move = {
  at: 112.31,
  for: 23.52,
  ease: Easing.bezier(0.065, 0.545, 0.328, 1),
};
/** The press: cursor down and up, then the button two frames behind it. */
const PRESS = [131, 135, 139] as const;
const PRESSED = [133, 137, 141] as const;
const WIPE: Move = {
  at: 135.62,
  for: 13.38,
  ease: Easing.bezier(0.141, 0.389, 0.256, 0.947),
};
const LEAVE_X: Move = {
  at: 138.6,
  for: 19.3,
  ease: Easing.bezier(0.739, 0, 0.757, 0.235),
};
const LEAVE_Y: Move = {
  at: 138.1,
  for: 27.82,
  ease: Easing.bezier(0.747, 0, 0.484, 0.979),
};
const EXIT: Move = {
  at: 137.58,
  for: 41.34,
  ease: Easing.bezier(1, 0.058, 0, 1),
};
const EXIT_BY = 237.66;
const END = 156;

// --- Geometry ---------------------------------------------------------------------

/** The window at the end of the dive: left edge, top edge, and its own type. */
const WINDOW = { x: 41.5, y: 93, size: 16.3, tracking: 0.01 };
const SIDEBAR = 256;
/**
 * Chrome pins the baseline of level type to whole pixels, so the slow end of a
 * push-in climbs in steps: 0.28px off the curve, 0.03px with this turn. It is
 * 0.15px across a label, and the least Skia does not round away. Words only: the
 * boxes stay level.
 */
const OFF_GRID: CSSProperties = { display: "inline-block", rotate: "0.04deg" };
/** Clear space round the window inside its own layer. */
const MARGIN = 20;
const PERSPECTIVE = 1300;
const FIELD = { x: 309, y: 196.5, w: 849.6, h: 101.2, pad: 32.5 };
const BUTTON = { gap: 50, w: 285.6, h: 96.1, pad: 36, size: 41.2 };
const CLOSE_SIZE = 40;
const CLOSE_TRACKING = 0.007;
/** Where the cursor comes to rest on the button, and where it starts from. */
const HAND = { x: 0.674, y: 56.8, fromX: 122.2, fromY: 277.7, turn: 5.35 };
const HAND_PATH =
  "M0.94 16.18A8.38 8.38 0 0 1 13.93 8.06L54.46 35.43A7.51 7.51 0 0 1 51.1 49.12L36.56 50.74A9.75 9.75 0 0 0 29.43 55.18L21.65 67.34A7.61 7.61 0 0 1 7.7 64.3Z";

// --- Copy -------------------------------------------------------------------------

export interface SidebarItem {
  label: string;
  /** Any 24x24 element. Unset, the row takes the next icon of the built-in set. */
  icon?: ReactNode;
}
export interface FormField {
  label: string;
  /** One box per entry, side by side. */
  placeholders: string[];
}

export const DEFAULT_ITEMS =
  "Account | Appearance | Notifications | Controls | Billing | Connectors | Skills";
export const DEFAULT_FIELDS: FormField[] = [
  { label: "Server URL", placeholders: ["https://mcp.example.com/mcp"] },
  { label: "Environment", placeholders: ["Key", "Value"] },
];

/** `items` as rows, from an array or an "A | B | C" string. */
export function resolveItems(items: string | SidebarItem[]): SidebarItem[] {
  if (typeof items !== "string") return items;
  return items
    .split("|")
    .map((label) => ({ label: label.trim() }))
    .filter((i) => i.label);
}

const S = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const glyph = (d: string, circles: [number, number, number][] = []) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden
    style={{ display: "block", width: "100%", height: "100%" }}
  >
    <path d={d} {...S} />
    {circles.map(([cx, cy, r]) => (
      <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} {...S} />
    ))}
  </svg>
);
const SEARCH = glyph("M15.6 15.6L20.5 20.5", [[10.5, 10.5, 6.8]]);
const CHEVRON = glyph("M9 5.5L15.5 12L9 18.5");
const ICONS = [
  glyph("M6.3 18.6C7.3 16.4 9.5 15.2 12 15.2S16.7 16.4 17.7 18.6", [
    [12, 12, 9],
    [12, 9.7, 2.9],
  ]),
  glyph("M12 3V21M12 12H21", [[12, 12, 9]]),
  glyph("M6 16.5V11A6 6 0 0 1 18 11V16.5L19.5 18.5H4.5ZM10.3 21.3H13.7"),
  glyph("M2.5 8H13M19 8H21.5M2.5 16H5M11 16H21.5", [
    [16, 8, 2.8],
    [8, 16, 2.8],
  ]),
  glyph(
    "M5.5 5.5H18.5A2.5 2.5 0 0 1 21 8V16A2.5 2.5 0 0 1 18.5 18.5H5.5A2.5 2.5 0 0 1 3 16V8A2.5 2.5 0 0 1 5.5 5.5ZM3 10H21",
  ),
  glyph("M9 3V8M15 3V8M5.5 8H18.5V11A6.5 6.5 0 0 1 5.5 11ZM12 17.5V21.5"),
  glyph("M4.5 4V20M9 4V20M13.5 4L19.5 20"),
];

const MARK = (
  <svg
    viewBox="0 0 464 409"
    aria-hidden
    style={{ display: "block", width: "100%", height: "100%" }}
  >
    <g transform="translate(0,409) scale(0.1,-0.1)" fill="currentColor">
      <path d="M589 3805 c-167 -41 -305 -149 -380 -297 -60 -120 -59 -84 -59 -1239 0 -1004 1 -1059 19 -1112 48 -147 148 -226 331 -262 100 -20 127 -33 186 -87 53 -49 74 -109 74 -212 1 -121 42 -196 133 -244 l52 -27 980 -3 c883 -3 986 -1 1042 13 75 21 133 67 171 139 l27 51 3 315 c2 173 2 342 0 374 l-3 60 -31 -50 c-36 -59 -101 -115 -170 -146 l-49 -23 -810 -3 c-591 -2 -825 0 -865 8 -128 28 -258 121 -325 234 -65 110 -66 128 -63 826 l3 625 24 58 c44 111 147 210 270 259 l56 23 830 3 c809 2 831 2 895 -18 80 -25 149 -74 198 -142 l37 -52 3 334 c3 367 -3 418 -56 494 -30 44 -98 91 -152 106 -22 6 -457 10 -1175 9 -923 -1 -1151 -3 -1196 -14z M3800 2983 c-327 -196 -598 -361 -602 -367 -4 -6 -7 -254 -5 -550 l2 -540 145 -91 c80 -50 208 -130 285 -177 77 -47 283 -174 457 -282 174 -108 326 -196 337 -196 11 0 27 7 35 16 14 14 16 141 16 1254 0 781 -4 1248 -10 1264 -7 20 -16 26 -37 26 -18 -1 -232 -123 -623 -357z" />
    </g>
  </svg>
);

// --- Timing -----------------------------------------------------------------------

export interface McpConnectTiming {
  /** The text in the field once typing is done. */
  value?: string;
  /** Characters already in the field when the camera cuts to it. */
  prefilled?: number;
  /** Frames per typed character. */
  typeSpeed?: number;
  /** Extra frames the lockup rests before the window rises. */
  titleHold?: number;
  /** Extra frames at the end. */
  endHold?: number;
  speed?: number;
}

export const DEFAULT_VALUE = "npx @snapcn/mcp";

/** Characters by code point, so an emoji is never typed in halves. */
const chars = (s: string) => Array.from(s);

/** Frames (30fps) the scene slides by: before the window, and after typing. */
export function delays({
  value = DEFAULT_VALUE,
  prefilled = 3,
  typeSpeed = 2,
  titleHold = 0,
}: McpConnectTiming = {}) {
  const typed = Math.max(0, chars(value).length - Math.max(0, prefilled));
  const lastKey = TYPE_AT + Math.max(0, typed - 1) * typeSpeed;
  // Short copy may bring the pan forward, but never ahead of the cut.
  const typing = Math.max(CUT + 6 - PAN.at, lastKey - TYPED_AT);
  return { title: Math.max(0, titleHold), typing };
}

/** Length of the whole scene in frames at `fps`. */
export function mcpConnectFrames(props: McpConnectTiming = {}, fps = CLOCK) {
  const d = delays(props);
  const total = END + d.title + d.typing + Math.max(0, props.endHold ?? 0);
  return Math.max(1, Math.round((total * fps) / CLOCK / (props.speed || 1)));
}

/** How many characters show at clock `k`, as a fraction between two keys. */
export function typedAt(k: number, total: number, from: number, every: number) {
  const n = from + (k - TYPE_AT) / Math.max(0.01, every) + 1;
  return Math.min(total, Math.max(Math.min(from, total), n));
}

// --- Component --------------------------------------------------------------------

let ctx: CanvasRenderingContext2D | null = null;
/** Width in em of a line of type, so layout can be worked out before it paints. */
function ems(text: string, font: string, weight: number, tracking = 0) {
  if (typeof document !== "undefined")
    ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return chars(text).length * 0.55;
  ctx.font = `${weight} 100px ${font}`;
  return ctx.measureText(text).width / 100 + chars(text).length * tracking;
}

/** A `public/` path needs `staticFile` in a render and not in a page's Player. */
function source(src: string) {
  if (/^([a-z]+:|\/\/)/i.test(src) || getRemotionEnvironment().isPlayer)
    return src;
  const base = staticFile("_").slice(0, -2);
  if (base && src.startsWith(`${base}/`)) return src;
  return staticFile(src.replace(/^\/+/, ""));
}

export interface McpConnectProps extends McpConnectTiming {
  /** The word that opens the scene, and where it breaks (characters, 0 = middle). */
  intro?: string;
  splitAt?: number;
  /** The lockup: a word either side of the logo tile. */
  brand?: string;
  suffix?: string;
  /** Image URL, `public/` path or any element. Unset, the snapcn mark. */
  logo?: string | ReactNode;
  /** The tile behind the logo. "transparent" for an icon that has its own. */
  logoBackground?: string;
  logoColor?: string;
  /** Share of the tile the logo fills; 1 is edge to edge. */
  logoScale?: number;
  /** Tile side, px on the 884x490 stage. */
  logoSize?: number;
  /** Sidebar rows, as an array or "A | B | C". */
  items?: string | SidebarItem[];
  /** The lit row, counted from 1. It also names the breadcrumb. */
  activeItem?: number;
  searchLabel?: string;
  pageTitle?: string;
  description?: string;
  /** The field the camera dives into. */
  label?: string;
  placeholder?: string;
  /** The fields below it. */
  fields?: FormField[];
  button?: string;
  buttonDone?: string;
  /** Colour of the logo tile and the finished button. Unset, the theme's primary. */
  accent?: string;
  accentForeground?: string;
  cursor?: boolean;
  /** Degrees the window leans back as it rises. */
  tilt?: number;
  /** Carry the row up and out at the end, or leave it resting. */
  exit?: boolean;
  fontFamily?: string;
  /** The title's page. */
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
  /** The window and the close-up. */
  appTheme?: Partial<SnapCnTheme>;
  appMode?: "light" | "dark";
}

export function McpConnect({
  intro = "Introducing",
  splitAt = 0,
  brand = "snapcn",
  suffix = "MCP",
  logo,
  logoBackground,
  logoColor,
  logoScale = 0.56,
  logoSize = 68,
  items = DEFAULT_ITEMS,
  activeItem = 6,
  searchLabel = "Search",
  pageTitle = "Add MCP Server",
  description = "Give your agent new tools. It can use them in every conversation.",
  label = "Command",
  placeholder = "npx my-mcp-server",
  value = DEFAULT_VALUE,
  prefilled = 3,
  typeSpeed = 2,
  fields = DEFAULT_FIELDS,
  button = "Connect",
  buttonDone = "Connected",
  accent,
  accentForeground,
  cursor = true,
  tilt = 28.3,
  exit = true,
  titleHold = 0,
  speed = 1,
  fontFamily,
  theme,
  mode = "light",
  appTheme,
  appMode = "dark",
}: McpConnectProps) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const page = useSnapCnTheme(theme, mode);
  const app = useSnapCnTheme(appTheme, appMode);
  const font =
    resolveFont(fontFamily || page.fontFamily || app.fontFamily) ?? INTER;

  // Widths come from the font, so lay out again once it is really there.
  const [handle] = useState(() => delayRender("mcp-connect font"));
  const [, setReady] = useState(false);
  const release = useCallback(() => continueRender(handle), [handle]);
  useEffect(() => {
    let live = true;
    Promise.all([waitUntilDone(), document.fonts.ready])
      .catch(() => undefined)
      .then(() => {
        if (live) setReady(true);
        requestAnimationFrame(release);
      });
    return () => {
      live = false;
      release();
    };
  }, [release]);

  const u = Math.min(H / STAGE_H, W / STAGE_MIN_W);
  const px = (n: number) => n * u;
  const stageW = W / u;
  const midY = H / u / 2;
  /** Stage y, kept the same distance from the middle of a taller frame. */
  const y = (n: number) => px(n - STAGE_H / 2 + midY);

  const wait = delays({ value, prefilled, typeSpeed, titleHold });
  const clock = (frame * CLOCK * speed) / fps;
  /** Title, window and typing run on `k`; the pan and after on `t`. */
  const k = clock <= RISE.at ? clock : Math.max(RISE.at, clock - wait.title);
  const t = clock - wait.title - wait.typing;

  const tint = accent || page.primary;
  const onTint = accentForeground || page.primaryForeground;
  const type: CSSProperties = {
    fontFamily: font,
    fontWeight: 400,
    whiteSpace: "pre",
    textRendering: "geometricPrecision",
    letterSpacing: `${CLOSE_TRACKING}em`,
    lineHeight: 1,
  };
  /** A hairline as an inset ring: Chrome rounds a border down to whole pixels. */
  const ring = (width: number, color: string) =>
    `inset 0 0 0 ${px(width)}px ${color}`;
  const smooth = getRemotionEnvironment().isRendering
    ? null
    : ({ willChange: "transform" } as const);

  if (k < CUT) {
    return (
      <AbsoluteFill style={{ background: page.background, overflow: "hidden" }}>
        {title()}
        {k > RISE.at && appWindow()}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: app.background, overflow: "hidden" }}>
      {closeUp()}
    </AbsoluteFill>
  );

  function title() {
    const letters = chars(intro);
    const at = splitAt > 0 ? splitAt : Math.ceil(letters.length / 2);
    const open = along(k, SPLIT) * SPLIT_BY;
    const introSize =
      69.6 *
      Math.min(1, (stageW - 150) / (ems(intro, font, 500, -0.032) * 69.6));
    const half = Math.max(
      ems(brand, font, 600, -0.024),
      ems(suffix, font, 600, -0.024),
    );
    const size =
      52.4 * Math.min(1, (stageW / 2 - logoSize / 2 - 30) / (half * 52.4));
    const grown = along(k, ICON);
    const side = logoSize * grown;
    const word = (text: string, from: "left" | "right", gap: number) => (
      <span
        style={{
          ...type,
          position: "absolute",
          top: 0,
          [from]: `calc(50% + ${px(gap)}px)`,
          transform: "translateY(-50%)",
          fontSize: px(size),
          fontWeight: 600,
          letterSpacing: "-0.024em",
          opacity: ramp(k, 12, 21.5),
        }}
      >
        {text}
      </span>
    );
    return (
      <>
        <div
          style={{
            ...type,
            position: "absolute",
            top: y(241.3),
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            transform: "translateY(-50%)",
            fontSize: px(introSize),
            fontWeight: 500,
            letterSpacing: "-0.032em",
            color: page.foreground,
            opacity: 1 - ramp(k, 8.4, 17.1),
          }}
        >
          <span style={{ transform: `translateX(${px(-open)}px)` }}>
            {letters.slice(0, at).join("")}
          </span>
          <span
            style={{ transform: `translateX(${px(open * SPLIT_RIGHT)}px)` }}
          >
            {letters.slice(at).join("")}
          </span>
        </div>
        {/* The tile holds the middle of the frame and pushes the words apart. */}
        <div
          style={{
            position: "absolute",
            top: y(247.4),
            left: 0,
            right: 0,
            color: page.foreground,
            // Gone once the window is over it: long names reach past its edge.
            opacity: 1 - ramp(k, 47, 52),
          }}
        >
          {word(brand, "right", side * 0.58 + 6)}
          {word(suffix, "left", side * 0.42 + 18)}
          <div
            style={{
              position: "absolute",
              left: "50%",
              width: px(logoSize),
              height: px(logoSize),
              transform: `translate(-50%, -50%) scale(${grown})`,
              borderRadius: px(logoSize * 0.075),
              overflow: "hidden",
              background: logoBackground || tint,
              color: logoColor || onTint,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: `${logoScale * 100}%`,
                height: `${logoScale * 100}%`,
              }}
            >
              {typeof logo === "string" && logo ? (
                <Img
                  src={source(logo)}
                  style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    maxWidth: "none",
                    objectFit: "contain",
                  }}
                />
              ) : (
                logo || MARK
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  function appWindow() {
    const rise = along(k, RISE);
    const dive = 1 + 0.56 * along(k, DIVE);
    const rows = resolveItems(items);
    const lit = Math.min(rows.length, Math.max(1, activeItem)) - 1;
    const em = WINDOW.size;
    const windowW = Math.max(700, stageW * 1.29);
    const windowH = (H / u) * 1.8;
    /** A layer in the window's plane, `out` px larger than it on every side. */
    const tilted = (out: number): CSSProperties => ({
      position: "absolute",
      left: px(WINDOW.x - out),
      top: y(WINDOW.y - out),
      transformOrigin: `${px(442 - WINDOW.x + out)}px ${px(out)}px`,
      transform: `translate(${px(mix(-11.2, -14, rise))}px, ${px(mix(377.4, 47.3, rise))}px) rotateX(${-tilt * (1 - rise)}deg) scale(${mix(0.6395, 0.7718, rise)})`,
      ...smooth,
    });
    // Hairlines are the theme's ink thinned out: at this size its own border
    // colour all but vanishes.
    const edge = withAlpha(app.foreground, 0.3);
    const field = (
      text: string,
      key: string,
      { active = false, last = true } = {},
    ): React.ReactElement => (
      <div
        key={key}
        style={{
          flex: 1,
          minWidth: 0,
          // In a row of boxes the last one takes the slack and bleeds off frame.
          maxWidth: last ? undefined : px(374),
          height: px(37.5),
          display: "flex",
          alignItems: "center",
          paddingLeft: px(active ? 11 : 14),
          paddingBottom: px(2.4),
          boxSizing: "border-box",
          overflow: "hidden",
          borderRadius: px(12),
          boxShadow: active
            ? ring(1.6, withAlpha(app.foreground, 0.25))
            : ring(1, app.input),
          background: active ? app.secondary : "transparent",
          color: withAlpha(app.mutedForeground, 0.85),
        }}
      >
        {text}
      </div>
    );
    return (
      <AbsoluteFill
        style={{
          transformOrigin: `${stageW * 0.431 * u}px ${y(300)}px`,
          transform: `scale(${dive})`,
          perspective: px(PERSPECTIVE),
          perspectiveOrigin: "50% 50%",
        }}
      >
        {/* Chrome leaves pinholes where the tiles of a tilted layer meet. A plain
            panel behind the window keeps the page from showing through. */}
        <div
          style={{
            ...tilted(-9),
            width: px(windowW - 18),
            height: px(windowH - 18),
            borderRadius: px(20),
            background: app.background,
          }}
        />
        {/* A clear margin inside the tilted layer, so its slanted edges stay smooth. */}
        <div style={{ ...tilted(MARGIN), padding: px(MARGIN) }}>
          <div
            style={{
              ...type,
              letterSpacing: `${WINDOW.tracking}em`,
              width: px(windowW),
              height: px(windowH),
              boxSizing: "border-box",
              padding: px(4),
              borderRadius: px(29),
              overflow: "hidden",
              background: app.background,
              boxShadow: ring(4, edge),
              color: app.mutedForeground,
              fontSize: px(em),
              display: "flex",
            }}
          >
            <div
              style={{
                width: px(SIDEBAR - 4),
                flexShrink: 0,
                boxSizing: "border-box",
                padding: `${px(17.5)}px ${px(12)}px 0 ${px(10.5)}px`,
                boxShadow: `inset ${px(-1.3)}px 0 0 ${app.border}`,
              }}
            >
              {row(searchLabel, SEARCH, {
                height: px(42.5),
                marginBottom: px(8.2),
                background: app.secondary,
                fontSize: px(em * 1.08),
              })}
              {rows.map((r, i) =>
                row(r.label, r.icon ?? ICONS[i % ICONS.length], {
                  height: px(46),
                  margin: i === lit ? `${px(6.6)}px 0` : `${px(3)}px 0`,
                  ...(i === lit
                    ? {
                        background: withAlpha(app.foreground, 0.14),
                        color: app.foreground,
                      }
                    : null),
                }),
              )}
            </div>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                padding: `${px(20.4)}px ${px(30)}px 0 ${px(30)}px`,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  height: px(30),
                  fontSize: px(22),
                  letterSpacing: "-0.047em",
                }}
              >
                {rows[lit]?.label}
                <span
                  style={{
                    width: px(18),
                    height: px(18),
                    margin: `0 ${px(8.3)}px`,
                  }}
                >
                  {CHEVRON}
                </span>
                <span style={{ color: app.foreground }}>{pageTitle}</span>
              </div>
              <div style={{ marginTop: px(26.1) }}>{description}</div>
              <div style={{ marginTop: px(29.3), marginBottom: px(7.7) }}>
                {label}
              </div>
              <div style={{ display: "flex" }}>
                {field(placeholder, "active", { active: true })}
              </div>
              {fields.map((f, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat
                <div key={i}>
                  <div
                    style={{
                      marginTop: px(44.4),
                      marginBottom: px(9.8),
                    }}
                  >
                    {f.label}
                  </div>
                  <div style={{ display: "flex", gap: px(7) }}>
                    {f.placeholders.map((p, j) =>
                      field(p, `${j}-${p}`, {
                        last: j === f.placeholders.length - 1,
                      }),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  function row(text: string, icon: ReactNode, style: CSSProperties) {
    return (
      <div
        key={text}
        style={{
          display: "flex",
          alignItems: "center",
          borderRadius: px(12),
          paddingLeft: px(16),
          ...style,
        }}
      >
        <span
          style={{
            width: px(18),
            height: px(18),
            marginRight: px(13),
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        {text}
      </div>
    );
  }

  function closeUp() {
    const letters = chars(value);
    const shown = typedAt(k, letters.length, prefilled, typeSpeed);
    const line = letters.slice(0, Math.floor(shown + 1e-6)).join("");
    const width = (s: string, weight = 400) =>
      ems(s, font, weight, CLOSE_TRACKING) * CLOSE_SIZE;

    const fieldW = Math.max(FIELD.w, width(value) + FIELD.pad * 2 + 20);
    const buttonW = Math.max(
      BUTTON.w,
      Math.max(width(button, 500), width(buttonDone, 500)) + BUTTON.pad * 2,
    );
    const fieldX = stageW * (FIELD.x / 884);
    // Copy that runs past the frame takes the camera with it, between keys as
    // well as on them so the follow never steps.
    const next = letters.slice(0, Math.ceil(shown)).join("");
    const caret = mix(width(line), width(next), shown % 1);
    const follow = Math.max(
      0,
      fieldX + FIELD.pad + caret - (stageW - 0.12 * stageW),
    );
    const buttonAt = fieldX + fieldW + BUTTON.gap;
    const pan = mix(follow, buttonAt + buttonW / 2 - stageW / 2, along(t, PAN));
    const push = mix(0.7868, 1, along(k, PUSH));
    const lift = exit ? along(t, EXIT) * EXIT_BY : 0;
    const wipe = along(t, WIPE);
    const press = (at: readonly [number, number, number], by: number) =>
      1 - by * (t < at[1] ? ramp(t, at[0], at[1]) : 1 - ramp(t, at[1], at[2]));

    const face = (text: string, color: string, style: CSSProperties) => (
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingTop: px(3),
          boxSizing: "border-box",
          fontSize: px(BUTTON.size),
          fontWeight: 500,
          color,
          ...style,
        }}
      >
        <span style={OFF_GRID}>{text}</span>
      </div>
    );

    const restX = stageW / 2 - buttonW / 2 + buttonW * HAND.x;
    const restY = 199.4 + HAND.y;
    const handX =
      restX + HAND.fromX * (1 - along(t, HAND_X)) + 138.6 * along(t, LEAVE_X);
    const handY =
      restY + HAND.fromY * (1 - along(t, HAND_Y)) - 363.8 * along(t, LEAVE_Y);
    const turn = HAND.turn - 59 * (1 - along(t, HAND_TURN));

    return (
      <>
        <div
          style={{
            ...type,
            position: "absolute",
            inset: 0,
            fontSize: px(CLOSE_SIZE),
            transformOrigin: `${px(fieldX + 5)}px ${y(247.2)}px`,
            transform: `translate(${px(-pan)}px, ${px(-lift)}px) scale(${push})`,
            ...smooth,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: px(fieldX + 6),
              top: y(154.9),
              transform: "translateY(-50%)",
              color: app.mutedForeground,
            }}
          >
            <span style={OFF_GRID}>{label}</span>
          </div>
          <div
            style={{
              position: "absolute",
              left: px(fieldX),
              top: y(FIELD.y),
              width: px(fieldW),
              height: px(FIELD.h),
              boxSizing: "border-box",
              paddingLeft: px(FIELD.pad),
              paddingBottom: px(5),
              display: "flex",
              alignItems: "center",
              borderRadius: px(26),
              boxShadow: ring(2.8, withAlpha(app.foreground, 0.37)),
              background: app.secondary,
              color: app.foreground,
            }}
          >
            <span style={OFF_GRID}>{line}</span>
          </div>
          <div
            style={{
              position: "absolute",
              left: px(buttonAt + TRAIL_BY * (1 - along(t, TRAIL))),
              top: y(199.4),
              width: px(buttonW),
              height: px(BUTTON.h),
              transform: `scale(${press(PRESSED, 0.0504)})`,
            }}
          >
            {face(button, app.background, {
              background: app.foreground,
              borderRadius: px(23),
            })}
            {wipe > 0 &&
              face(buttonDone, onTint, {
                background: tint,
                borderRadius: px(23),
                clipPath: `inset(0 0 0 ${(1 - wipe) * 100}% round ${px(23)}px)`,
              })}
          </div>
        </div>
        {cursor && t > HAND_TURN.at && (
          <svg
            aria-hidden
            width={px(64)}
            height={px(80)}
            viewBox="0 0 64 80"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              overflow: "visible",
              transformOrigin: "0 0",
              transform: `translate(${px(handX)}px, ${y(handY)}px) rotate(${turn}deg) scale(${press(PRESS, 0.088)})`,
              filter: `drop-shadow(${px(-3)}px ${px(1)}px ${px(3)}px rgba(0, 0, 0, 0.35))`,
            }}
          >
            <path
              d={HAND_PATH}
              fill={app.background}
              stroke={app.foreground}
              strokeWidth={3.1}
            />
          </svg>
        )}
      </>
    );
  }
}

export default McpConnect;
