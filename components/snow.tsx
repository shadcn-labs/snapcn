"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useSaleLeft } from "@/components/sale-banner";

type Flake = { fall: CSSProperties; dot: CSSProperties };

/**
 * One short snowfall when the visitor lands on the page, while the Christmas
 * sale is theirs to see (`useSaleLeft`, so it follows the banner: same window,
 * same `?banner=preview`, not for paying accounts). Panelo UI's snow, ported.
 *
 * One fall, no loop: flakes start over a few seconds, drift down with a gentle
 * sway, fade before the bottom, and the layer removes itself after the last.
 * Each flake gets a depth from far (small, faint, slow, soft) to near (bigger,
 * brighter, faster), biased far. Falling and swaying run on two nested spans so
 * the sideways ease never fights the steady fall. Transforms and opacity only.
 * Pointer-transparent, hidden from assistive tech, skipped under reduced
 * motion. Built after mount, so random positions never meet the server render.
 */
export function Snow() {
  const on = useSaleLeft() !== null;
  const fell = useRef(false);
  const [flakes, setFlakes] = useState<Flake[] | null>(null);

  useEffect(() => {
    if (!on || fell.current) return;
    fell.current = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const count = Math.round(Math.min(64, Math.max(24, innerWidth / 24)));
    let last = 0;
    const made = Array.from({ length: count }, (): Flake => {
      const depth = Math.random() ** 1.6;
      const size = 2 + depth * 3.5;
      const fall = 11 - depth * 5 + Math.random() * 1.5;
      const delay = Math.random() * 3.5;
      const sway = 2.5 + Math.random() * 2;
      last = Math.max(last, delay + fall);
      return {
        fall: {
          left: `${Math.random() * 100}%`,
          width: size,
          height: size,
          animationDuration: `${fall}s`,
          animationDelay: `${delay}s`,
          "--o": 0.45 + depth * 0.5,
        } as CSSProperties,
        dot: {
          animationDuration: `${sway}s`,
          animationDelay: `${-Math.random() * sway}s`,
          "--sway": `${6 + depth * 18}px`,
          filter: depth < 0.25 ? "blur(0.5px)" : undefined,
        } as CSSProperties,
      };
    });
    setFlakes(made);
    const id = setTimeout(() => setFlakes(null), (last + 0.3) * 1000);
    return () => clearTimeout(id);
  }, [on]);

  if (!flakes) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-60 overflow-hidden"
    >
      <style>{`.snow-flake { position: absolute; top: -8px; animation: snow-fall linear both; }
.snow-flake > span { display: block; width: 100%; height: 100%; border-radius: 9999px; animation: snow-sway ease-in-out infinite alternate; }
@keyframes snow-fall { 0% { translate: 0 0; opacity: 0; } 6%, 80% { opacity: var(--o); } 100% { translate: 0 calc(100vh + 16px); opacity: 0; } }
@keyframes snow-sway { from { translate: calc(var(--sway) * -1) 0; } to { translate: var(--sway) 0; } }`}</style>
      {flakes.map((f, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, built once
        <span key={i} className="snow-flake" style={f.fall}>
          <span
            style={f.dot}
            className="bg-[rgb(176_198_228)] shadow-[0_0_4px_rgb(176_198_228/0.9)] dark:bg-white dark:shadow-[0_0_4px_rgb(255_255_255/0.5)]"
          />
        </span>
      ))}
    </div>
  );
}
