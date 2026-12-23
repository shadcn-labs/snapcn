"use client";

import { loadFont } from "@remotion/google-fonts/Inter";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useId, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  getRemotionEnvironment,
  interpolateColors,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  resolveFont,
  type SnapCnTheme,
  useSnapCnTheme,
} from "@/lib/snap-cn-ui";

/**
 * Photo Carousel: a full-frame photo types its caption, shrinks into one card
 * of an edge-to-edge strip while its neighbours drop into line around it, and
 * the strip whips along from captioned card to captioned card. The strip is a
 * ring, so the last whip lands on the opening photo, which grows back to full
 * frame: the end of the scene is its first frame.
 *
 * The opening, the strip and the pans are measured off an 884x490 recording of
 * a 24fps film (the shrink to 0.3px, the pans to 0.9px). The ring and the
 * way home are ours; the recording stops during its second pan.
 *
 * Distances are px on a 1280x720 stage. Timings are frames at 30fps and hold at
 * any fps.
 */

const { fontFamily: INTER } = loadFont("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const CLOCK = 30;
/** The opening photo rests this much larger than it needs to cover the frame. */
const OVERSCAN = 1.255;
const SHRINK = 26.6;
const shrinkEase = Easing.bezier(0.4, 0, 0, 1);
/** The opening caption cuts, not fades, this long into the shrink. */
const CAPTION_CUT = 8;
/** The first pan starts inside the shrink, and is this share of a full one. */
const FIRST_WAIT = 8.8;
const FIRST_SHARE = 0.611;
const firstEase = Easing.bezier(0.672, 0, 0.161, 1);
/** A later pan creeps before it whips. The creep is the pause on a card. */
const nextEase = Easing.bezier(1, 0, 0.39, 1);
/** Each pan starts just before the one ahead of it has landed. */
const OVERLAP = 0.65;
/** The way home: the photo starts growing before the last pan lands. */
const GROW = 30;
const GROW_LEAD = 14;
const growEase = Easing.bezier(0.6, 0, 0.1, 1);
/** How long the last card is held when the strip does not loop. */
const TAIL = 30;
/** Exposure, frames: a 180 degree shutter plus what the recording's codec adds. */
const SHUTTER = 0.54;
/** Slow push on a captioned photo, per frame, and the opening photo's share of it. */
const PUSH = 0.002;
const OPENER_PUSH = 0.36;
/** One character's fade. */
const TYPE_FADE = 11;

/**
 * How the cards around the opening photo arrive: they cut in off their marks,
 * snap level, then slide home. [frames into the shrink, x, y], by place from the photo.
 */
const ARRIVALS: Record<number, readonly [number, number, number]> = {
  [-2]: [6.4, -84, -94],
  [-1]: [11.4, -90, 72],
  1: [7.6, 54, -39],
  2: [8.9, 98, 74],
};
/**
 * The card right after the photo runs on under its neighbour, px, because the two
 * slide in at different speeds and would part otherwise. Spaced or rounded cards
 * cannot hide that, so there the pair travels together.
 */
const TUCK = 65;
const slideEase = Easing.bezier(0, 0, 0.127, 1);

/** Sizes for cards that do not give one: the recording's own run of cards. */
const CAPTIONED_SIZE = [667, 504] as const;
const PLAIN_SIZES = [
  [210, 205],
  [284, 249],
  [301, 395],
  [450, 385],
  [550, 434],
] as const;
const OPENER_SIZE = [461, 255] as const;

export interface PhotoCard {
  /** Image or video URL, absolute or under `public/`. Clips play muted. */
  src: string;
  /** px on a 1280x720 stage. */
  width?: number;
  height?: number;
  /** A captioned card is a stop: the strip pauses on it. */
  caption?: string;
  /** Which part of the photo survives the crop, as CSS `object-position`. */
  focus?: string;
  /** Nudge off the centre line, px. */
  y?: number;
}

const MEDIA = "https://media.snapcn.dev/demos/showcase";

export const DEFAULT_CARDS: readonly PhotoCard[] = [
  {
    src: `${MEDIA}/98f89cb9994f5c382ab964062c4039db.jpg`,
    caption: "Tell your story",
  },
  { src: `${MEDIA}/b25b82db2892efff9be3204e860d30ee.jpg` },
  { src: `${MEDIA}/stock-906.webp` },
  { src: `${MEDIA}/937438c560ada1c83317f2c11b3454b0.jpg` },
  {
    src: `${MEDIA}/821d815affa6496c39cbdeeec7a84603.jpg`,
    caption: "The idea",
  },
  { src: `${MEDIA}/stock-896.webp`, width: 450, height: 385 },
  { src: `${MEDIA}/stock-1016.webp`, width: 550, height: 434 },
  { src: `${MEDIA}/stock-857.webp`, caption: "The build", focus: "50% 70%" },
  { src: `${MEDIA}/stock-830.webp`, width: 434, height: 333 },
  {
    src: `${MEDIA}/438b9e6b50654a44d404fbf358c26e9f.webp`,
    width: 301,
    height: 395,
  },
  { src: `${MEDIA}/stock-888.webp`, width: 284, height: 249 },
  { src: `${MEDIA}/stock-903.webp`, caption: "The launch", focus: "50% 80%" },
  {
    src: `${MEDIA}/5e5305b05bd405a0d89570725434099e.webp`,
    width: 450,
    height: 385,
  },
  { src: `${MEDIA}/stock-788.webp`, width: 318, height: 320 },
  {
    src: `${MEDIA}/c9ebc6337aa2268ac4b357f9cb1ac547.jpg`,
    width: 168,
    height: 211,
  },
];

export interface PhotoCarouselProps {
  /** The strip, in order. The first card is the opening photo. A bare URL works too. */
  cards?: readonly (string | PhotoCard)[];
  /** Swaps the opening photo and leaves the rest of the strip alone. */
  photo?: string;
  /** New copy for the captioned cards, in order. An array, or "One | Two | Three". */
  captions?: string | readonly string[];
  captionColor?: string;
  /** Size of the opening caption, px on a 1280 stage. */
  openerSize?: number;
  /** Size of the captions on the cards, px on a 1280 stage. */
  captionSize?: number;
  /** A family from `fonts.ts`, or a CSS family you have loaded yourself. */
  fontFamily?: string;
  fontWeight?: number;
  /** Letter spacing, em. */
  tracking?: number;
  /** Darkens captioned photos so the copy reads, 0 to 1. */
  shade?: number;
  /** Frames the opening photo fills the frame. Grows by itself for long captions. */
  hold?: number;
  /** Frames between characters of the opening caption. */
  stagger?: number;
  /** Frames from one captioned card to the next. */
  pan?: number;
  /** Extra frames to rest on each captioned card. */
  dwell?: number;
  /** Which way the strip travels. */
  direction?: "left" | "right";
  /** Return to the opening photo and start again. Off, it ends on the last caption. */
  loop?: boolean;
  /** Where a captioned card stops, 0 to 1 across the frame. */
  anchor?: number;
  /** Size of every card. */
  cardScale?: number;
  /** Space between cards, px. */
  gap?: number;
  /** Corner radius, px. */
  radius?: number;
  /** How far off their marks the neighbours arrive. 0 has them already in line. */
  scatter?: number;
  /** Slow push into captioned photos. 0 is none. */
  push?: number;
  /** 0 is none, 1 is a 180 degree shutter. */
  motionBlur?: number;
  /** A flat colour, a CSS gradient or "transparent". Defaults to a soft wash of the theme. */
  background?: string;
  /** Playback rate: 2 plays the whole scene in half the frames. */
  speed?: number;
  theme?: Partial<SnapCnTheme>;
  mode?: "light" | "dark";
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mod = (a: number, n: number) => ((a % n) + n) % n;
const graphemes = (s: string) =>
  Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s),
    (g) => g.segment,
  );

type Card = Required<Omit<PhotoCard, "caption">> & { caption: string };

/** Fills in sizes and lays `photo` and `captions` over the cards. */
export function resolveCards({
  cards = DEFAULT_CARDS,
  photo,
  captions,
}: Pick<PhotoCarouselProps, "cards" | "photo" | "captions">): Card[] {
  const copy =
    typeof captions === "string"
      ? captions.split("|").map((c) => c.trim())
      : captions;
  let captioned = 0;
  let plain = 0;
  return cards.map((entry, i) => {
    const card: PhotoCard = typeof entry === "string" ? { src: entry } : entry;
    // The opening photo takes the first line even if its card had none.
    const speaks = i === 0 || card.caption !== undefined;
    const caption = (speaks && copy?.[captioned++]) ?? card.caption ?? "";
    const [w, h] =
      i === 0
        ? OPENER_SIZE
        : speaks
          ? CAPTIONED_SIZE
          : (PLAIN_SIZES[plain++ % PLAIN_SIZES.length] ?? OPENER_SIZE);
    return {
      src: (i === 0 && photo) || card.src,
      width: card.width ?? w,
      height: card.height ?? h,
      caption: caption || "",
      focus: card.focus ?? "50% 50%",
      y: card.y ?? 0,
    };
  });
}

type Timing = Pick<
  PhotoCarouselProps,
  "hold" | "stagger" | "pan" | "dwell" | "loop"
>;

/** When everything happens, frames at 30fps. */
export function schedule(
  cards: readonly Card[],
  { hold = 55, stagger = 2.4, pan = 55, dwell = 0, loop = true }: Timing = {},
) {
  // A long opening caption gets to finish, and to be read, before the shrink.
  const typed = graphemes(cards[0]?.caption ?? "").length * stagger;
  const shrinkAt = Math.max(hold, typed + TYPE_FADE + 15);
  /** Card index each pan lands on. `cards.length` is the opening photo, once round. */
  const stops = cards.flatMap((c, i) => (i > 0 && c.caption ? [i] : []));
  if (loop && cards.length > 0) stops.push(cards.length);
  let at = shrinkAt + FIRST_WAIT;
  const pans = stops.map((card, i) => {
    const length = pan * (i === 0 ? FIRST_SHARE : 1);
    const leg = { card, at, length, ease: i === 0 ? firstEase : nextEase };
    at += length + dwell - OVERLAP;
    return leg;
  });
  const last = pans[pans.length - 1];
  const landed = last ? last.at + last.length : shrinkAt + SHRINK;
  const growAt = loop
    ? Math.max(landed - GROW_LEAD, shrinkAt + SHRINK)
    : Number.POSITIVE_INFINITY;
  // Whole frames, so a render of one lap closes exactly.
  const total = Math.ceil(loop ? growAt + GROW : landed + TAIL);
  return { shrinkAt, pans, growAt, total };
}

/** Frames one lap takes. Set the composition's `durationInFrames` to it for a clean loop. */
export function photoCarouselFrames(
  props: PhotoCarouselProps = {},
  fps: number = CLOCK,
) {
  const { total } = schedule(resolveCards(props), props);
  return Math.round((total * fps) / CLOCK / (props.speed ?? 1));
}

/** Each card's centre along the strip, and how long the strip is, opening photo at 0. */
export function layout(cards: readonly Card[], gap = 0) {
  const first = cards[0]?.width ?? 0;
  let edge = -first / 2;
  const centres = cards.map((c) => {
    const centre = edge + c.width / 2;
    edge += c.width + gap;
    return centre;
  });
  return { centres, length: edge + first / 2 };
}

/** A neighbour's offset from its place on the strip, `age` frames after it cut in. */
export function arrival(age: number, x: number, y: number) {
  const drop = clamp01((age - 0.5) / 2.125);
  return {
    x: x * (1 - slideEase(clamp01((age - 2.31) / 6.9))),
    y: y * (1 - drop * drop * (3 - 2 * drop)),
  };
}

const arrivalOf = (place: number) => {
  const near = ARRIVALS[place];
  if (near) return near;
  const [at, x, y] = ARRIVALS[place < 0 ? -2 : 2] ?? [0, 0, 0];
  return [at + (Math.abs(place) - 2) * 1.25, x, place % 2 ? -y : y] as const;
};

const isVideo = (src: string) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(src);

/** The Player serves `public/` at the root; Studio and a render go through `staticFile()`. */
function resolveSrc(src: string): string {
  const isLocal = src.startsWith("/") && !src.startsWith("//");
  if (!isLocal || getRemotionEnvironment().isPlayer) return src;
  const base = staticFile("_").slice(0, -2);
  if (base && src.startsWith(`${base}/`)) return src;
  return staticFile(src.replace(/^\/+/, ""));
}

/** A plain <img> that holds the render until it loads: Remotion's <Img> hangs on some JPEGs. */
function Photo({ src, style }: { src: string; style: CSSProperties }) {
  const [handle] = useState(() => delayRender(`photo: ${src.slice(0, 120)}`));
  const release = useCallback(() => continueRender(handle), [handle]);
  return (
    // biome-ignore lint/performance/noImgElement: Remotion frame, not a Next route.
    <img // eslint-disable-line @remotion/warn-native-media-tag -- onLoad releases the frame
      src={src}
      alt=""
      style={style}
      onLoad={release}
      onError={release}
    />
  );
}

/** Shrinks copy whose longest word would not fit the card. A guess at width: 0.6em a character. */
const fitted = (copy: string, size: number, room: number) =>
  Math.min(
    size,
    room / (0.6 * Math.max(1, ...copy.split(/\s+/).map((w) => w.length))),
  );

export const PhotoCarousel = ({
  cards,
  photo,
  captions,
  captionColor = "#ffffff",
  openerSize = 53,
  captionSize = 90,
  fontFamily,
  fontWeight = 400,
  tracking = 0.01,
  shade = 0,
  hold,
  stagger = 2.4,
  pan,
  dwell,
  direction = "left",
  loop = true,
  anchor = 0.4645,
  cardScale = 1,
  gap = 0,
  radius = 0,
  scatter = 1,
  push = 1,
  motionBlur = 1,
  background,
  speed = 1,
  theme,
  mode,
}: PhotoCarouselProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = useSnapCnTheme(theme, mode);
  const id = useId().replace(/[^\w-]/g, "");

  const strip = resolveCards({ cards, photo, captions });
  const n = strip.length;
  const { shrinkAt, pans, growAt, total } = schedule(strip, {
    hold,
    stagger,
    pan,
    dwell,
    loop,
  });
  const { centres, length } = layout(strip, gap);
  const step = (CLOCK * speed) / fps;
  const f = loop ? mod(frame * step, total) : frame * step;
  /** Half the exposure, either side of the frame. */
  const open = (motionBlur * SHUTTER * step) / 2;

  // Photos further along the strip mount late; have them in the cache by then.
  const sources = strip.map((c) => c.src).join("\n");
  useEffect(() => {
    for (const src of sources.split("\n"))
      if (src && !isVideo(src)) new Image().src = resolveSrc(src);
  }, [sources]);

  // 1 on a 1280x720 stage; upright frames get cards that nearly fill their width.
  const stage = Math.min(width / 760, height / 720);
  const u = stage * cardScale;
  const away = direction === "left" ? 1 : -1;
  const centreOf = (place: number) =>
    Math.floor(place / n) * length + (centres[mod(place, n)] ?? 0);
  /** What the strip shows in the middle of the frame while it rests on a card. */
  const restOn = (place: number) =>
    centreOf(place) +
    (place % n === 0 ? 0 : (away * (0.5 - anchor) * width) / u);
  const cameraAt = (time: number) =>
    pans.reduce(
      (sum, p, i) =>
        sum +
        (restOn(p.card) - restOn(pans[i - 1]?.card ?? 0)) *
          p.ease(clamp01((time - p.at) / p.length)),
      0,
    );
  const camera = cameraAt(f);
  const streak = Math.abs(cameraAt(f + open) - cameraAt(f - open)) * u;

  /** The opening photo's scale over its card, on the way in (place 0) and home (place n). */
  const opener = strip[0];
  const cover = opener
    ? Math.max(
        1,
        OVERSCAN *
          Math.max(width / (opener.width * u), height / (opener.height * u)),
      )
    : 1;
  const scaleAt = (place: number, time: number) =>
    place === 0
      ? cover - (cover - 1) * shrinkEase(clamp01((time - shrinkAt) / SHRINK))
      : place === n && loop
        ? 1 + (cover - 1) * growEase(clamp01((time - growAt) / GROW))
        : 1;

  const lastPan = pans[pans.length - 1];
  const pushAt = (place: number) => {
    const leg = pans.find((p) => p.card === place);
    // The opening photo never stops pushing, so the seam of the loop does not show.
    if (place === 0)
      return (
        PUSH * OPENER_PUSH * (f + (loop && lastPan ? total - lastPan.at : 0))
      );
    return leg
      ? PUSH * (place === n ? OPENER_PUSH : 1) * Math.max(0, f - leg.at)
      : 0;
  };

  const tuck = scatter > 0 && gap === 0 && radius === 0 && n > 3 ? TUCK : 0;
  const reach = width / 2 / u + 120 + streak / u;
  const first = n ? Math.floor((camera - reach) / length) - 1 : 0;
  const laps = n ? Math.ceil((camera + reach) / length) + 1 - first : 0;
  const visible = Array.from({ length: laps * n }, (_, i) => first * n + i)
    .map((place) => {
      const tucked = place === 1 ? tuck : 0;
      const base = strip[mod(place, n)] as Card;
      const card = { ...base, width: base.width + tucked };
      const scale = scaleAt(place, f);
      const [cue, slide, dy] = arrivalOf(place);
      const dx = place === 1 && !tuck ? arrivalOf(2)[1] : slide;
      const age = f - shrinkAt - cue;
      const scattered = place !== 0 && scatter > 0 && f < shrinkAt + 40;
      const at = (time: number) =>
        scattered
          ? arrival(time - shrinkAt - cue, dx * scatter, dy * scatter)
          : { x: 0, y: 0 };
      const [here, before, after] = [at(f), at(f - open), at(f + open)];
      return {
        place,
        card,
        scale,
        x: away * (centreOf(place) + tucked / 2 + here.x - camera) * u,
        y: (card.y + here.y) * u,
        blurX: Math.abs(after.x - before.x) * u,
        blurY: Math.abs(after.y - before.y) * u,
        shown: !scattered || age >= -0.05,
        // The photo covers the pair beside it. The next pair out cuts in over everything.
        z:
          scale > 1
            ? 1
            : scattered && f < growAt && Math.abs(place) === 2
              ? 2
              : 0,
      };
    })
    .filter(
      (c) =>
        c.shown &&
        Math.abs(c.x) <
          width / 2 + (c.card.width * c.scale * u) / 2 + streak + 2,
    );

  const type: CSSProperties = {
    color: captionColor,
    fontFamily: resolveFont(fontFamily) ?? INTER,
    fontWeight,
    letterSpacing: `${tracking}em`,
    lineHeight: 1.08,
    textAlign: "center",
    textWrap: "balance",
    textRendering: "geometricPrecision",
  };
  // A box blur this long and a gaussian this wide have the same spread.
  const sigma = (px: number) => px / Math.sqrt(12);
  const blurred = (c: { blurX: number; blurY: number }) =>
    c.blurX > 0.5 || c.blurY > 0.5;

  // The wash is the theme's own page: card in the middle, a breath of ink at the edges.
  const ink = (by: number) =>
    interpolateColors(by, [0, 1], [t.background, t.foreground]);
  const wash = `radial-gradient(ellipse 36% 46% at 13% 104%, ${ink(0.035)}, transparent), radial-gradient(ellipse 78% 62% at 60% 48%, ${t.card} 28%, ${ink(0.02)})`;

  return (
    <AbsoluteFill
      style={{ background: background ?? wash, overflow: "hidden" }}
    >
      <svg aria-hidden width={0} height={0} style={{ position: "absolute" }}>
        <filter
          id={`${id}pan`}
          x="-25%"
          width="150%"
          y="0"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation={`${sigma(streak)} 0`} />
        </filter>
        {visible.filter(blurred).map((c) => (
          <filter
            key={c.place}
            id={`${id}c${c.place}`}
            x="-50%"
            width="200%"
            y="-50%"
            height="200%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur
              stdDeviation={`${sigma(c.blurX)} ${sigma(c.blurY)}`}
            />
          </filter>
        ))}
      </svg>
      {/* One blur over the whole strip: blurring cards one by one would let the
          page show through at every seam. */}
      <AbsoluteFill
        style={{
          isolation: "isolate",
          filter: streak > 0.5 ? `url(#${id}pan)` : undefined,
        }}
      >
        {visible.map((c) => {
          const { card, place } = c;
          const home = mod(place, n) === 0;
          // Laid out at its largest and scaled down, so it is sharp at full frame.
          const peak = c.scale > 1 ? cover : 1;
          const w = card.width * u * peak;
          const h = card.height * u * peak;
          const from = scaleAt(place, f - open);
          const to = scaleAt(place, f + open);
          const travel = (Math.abs(to - from) * card.width * u) / 2;
          const most = getRemotionEnvironment().isRendering ? 14 : 6;
          // Copies of a video would each decode it again.
          const copies =
            travel > 1 && !isVideo(card.src)
              ? Math.min(most, 1 + Math.ceil(travel / 2.5))
              : 1;
          const zoom = 1 + push * pushAt(place);
          const media: CSSProperties = {
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            maxWidth: "none",
            objectFit: "cover",
            objectPosition: card.focus,
            transform: zoom > 1 ? `scale(${zoom})` : undefined,
          };
          const face = (scale: number, i: number) => (
            <div
              key={i}
              aria-hidden={i > 0}
              style={{
                position: "absolute",
                left: -w / 2,
                top: -h / 2,
                width: w,
                height: h,
                overflow: "hidden",
                borderRadius: radius * u * peak,
                transform: `scale(${scale / peak})`,
                filter: blurred(c) ? `url(#${id}c${place})` : undefined,
                opacity: 1 / (i + 1),
              }}
            >
              {isVideo(card.src) ? (
                <OffthreadVideo
                  src={resolveSrc(card.src)}
                  muted
                  style={media}
                />
              ) : (
                <Photo src={resolveSrc(card.src)} style={media} />
              )}
              {shade > 0 && card.caption ? (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "#000000",
                    opacity: shade,
                  }}
                />
              ) : null}
              {card.caption && !home ? (
                <div
                  style={{
                    ...type,
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "0 5%",
                    fontSize: fitted(card.caption, captionSize * u, w * 0.88),
                  }}
                >
                  <span>{card.caption}</span>
                </div>
              ) : null}
            </div>
          );
          return (
            <div
              key={place}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 0,
                height: 0,
                zIndex: c.z,
                transform: `translate(${c.x}px, ${c.y}px)`,
              }}
            >
              {/* Zoom blur: copies across the exposure, smallest first. Each one's
                  opacity is its even share, so the stack is their average and the
                  rim fades by exactly how long the photo covered it. */}
              {Array.from({ length: copies }, (_, i) =>
                face(
                  copies > 1
                    ? Math.min(from, to) +
                        (Math.abs(to - from) * (i + 0.5)) / copies
                    : c.scale,
                  i,
                ),
              )}
            </div>
          );
        })}
      </AbsoluteFill>
      {opener?.caption && f < shrinkAt + CAPTION_CUT ? (
        <AbsoluteFill
          style={{
            ...type,
            alignItems: "center",
            justifyContent: "center",
            padding: "0 8%",
            fontSize: fitted(opener.caption, openerSize * stage, width * 0.82),
          }}
        >
          <span>
            {graphemes(opener.caption).map((char, i) => {
              const left = 1 - clamp01((f - 1 - i * stagger) / TYPE_FADE);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: characters repeat
                <span key={i} style={{ opacity: 1 - left * left }}>
                  {char}
                </span>
              );
            })}
          </span>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

export default PhotoCarousel;
