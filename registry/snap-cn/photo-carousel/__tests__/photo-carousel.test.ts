import { describe, expect, it } from "vitest";
import { getDefaults } from "@/lib/customizer-config";
import { photoCarouselConfig } from "../config";
import {
  arrival,
  DEFAULT_CARDS,
  layout,
  photoCarouselFrames,
  resolveCards,
  schedule,
} from "../index";

describe("photo-carousel", () => {
  it("previews exactly one lap, with the copy the cards ship with", () => {
    expect(photoCarouselConfig.durationInFrames).toBe(photoCarouselFrames());
    const { captions } = getDefaults(photoCarouselConfig.controls);
    expect(resolveCards({ captions: captions as string })).toEqual(
      resolveCards({}),
    );
  });

  it("stops on every captioned card and ends back on the opening photo", () => {
    const cards = resolveCards({});
    const { pans, growAt, total } = schedule(cards);
    const captioned = DEFAULT_CARDS.flatMap((c, i) =>
      i && c.caption ? [i] : [],
    );
    expect(pans.map((p) => p.card)).toEqual([...captioned, cards.length]);
    const last = pans[pans.length - 1];
    // The photo fills the frame after the strip has come to rest, never mid-pan.
    expect(total).toBeGreaterThan((last?.at ?? 0) + (last?.length ?? 0));
    expect(growAt).toBeLessThan(total);
    expect(Number.isInteger(total)).toBe(true);
    // Not looping, it ends on the last caption.
    expect(schedule(cards, { loop: false }).pans.map((p) => p.card)).toEqual(
      captioned,
    );
  });

  it("lays cards edge to edge, a gap apart, and closes the ring", () => {
    const cards = resolveCards({ cards: ["a.jpg", "b.jpg", "c.jpg"] });
    for (const gap of [0, 20]) {
      const { centres, length } = layout(cards, gap);
      expect(centres[0]).toBe(0);
      const ring = [...centres, length];
      const widths = [...cards, cards[0]].map((c) => c?.width ?? 0);
      for (let i = 1; i < ring.length; i++) {
        const apart = (ring[i] ?? 0) - (ring[i - 1] ?? 0);
        expect(apart).toBeCloseTo(
          ((widths[i] ?? 0) + (widths[i - 1] ?? 0)) / 2 + gap,
        );
      }
    }
  });

  it("takes bare URLs, a new photo and new captions", () => {
    const cards = resolveCards({
      cards: ["a.jpg", { src: "b.jpg", caption: "Old" }, "c.jpg"],
      photo: "z.jpg",
      captions: "First | Second",
    });
    expect(cards.map((c) => [c.src, c.caption])).toEqual([
      ["z.jpg", "First"],
      ["b.jpg", "Second"],
      ["c.jpg", ""],
    ]);
  });

  it("lets a long opening caption finish before the photo shrinks", () => {
    const caption = "A much longer opening line than most people would type";
    const { shrinkAt } = schedule(
      resolveCards({ cards: [{ src: "a.jpg", caption }] }),
    );
    expect(shrinkAt).toBeGreaterThan(caption.length * 2.4);
  });

  it("brings the neighbours level first, then home", () => {
    expect(arrival(0, 100, 50)).toEqual({ x: 100, y: 50 });
    expect(arrival(2.7, 100, 50).y).toBe(0);
    expect(arrival(2.7, 100, 50).x).toBeGreaterThan(70);
    expect(arrival(10, 100, 50)).toEqual({ x: 0, y: 0 });
  });
});
