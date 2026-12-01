import { AbsoluteFill, Composition, Loop, registerRoot, Sequence } from "remotion";
import { proRegistry } from "@/registry/snap-cn-pro/__index__";

/**
 * X post 1 Dec: nine Pro components in a 3×3 grid, 21s. Each cell renders its
 * component at its authoring size, scales the box down, and loops on its own length.
 */
const FPS = 30;
const LENGTH = 21 * FPS;
const GAP = 8;
const CELL_W = (1920 - GAP * 4) / 3;
const CELL_H = (1080 - GAP * 4) / 3;
export const SLUGS = "metal-chip,app-listing,glow-type,chat-cuts,clear-view,slam-type,lens-wall,glow-map,depth-swap".split(",");

const XGridDec01 = () => (
  <AbsoluteFill style={{ background: "#0a0a0a" }}>
    {SLUGS.map((slug, i) => {
      const { Component, config } = proRegistry[slug];
      const w = config.compositionWidth;
      return (
        <div
          key={slug}
          style={{
            position: "absolute",
            left: GAP + (i % 3) * (CELL_W + GAP),
            top: GAP + Math.floor(i / 3) * (CELL_H + GAP),
            width: CELL_W,
            height: CELL_H,
            overflow: "hidden",
            borderRadius: 12,
          }}
        >
          <div style={{ position: "absolute", width: w, height: config.compositionHeight, transform: `scale(${CELL_W / w})`, transformOrigin: "top left" }}>
            {/* Stagger each loop's phase so the nine cells never hit their blank intro frames together. */}
            <Sequence from={-Math.round(config.durationInFrames * ((i * 0.37) % 1))}>
              <Loop durationInFrames={config.durationInFrames}>
                <Component />
              </Loop>
            </Sequence>
          </div>
        </div>
      );
    })}
  </AbsoluteFill>
);

registerRoot(() => (
  <Composition id="XGridDec01" component={XGridDec01} durationInFrames={LENGTH} fps={FPS} width={1920} height={1080} />
));
