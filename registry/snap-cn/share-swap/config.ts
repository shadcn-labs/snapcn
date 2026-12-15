import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";

/** 107 frames: the line builds, swaps its ending, a share pill opens, is pressed and closes. */
export const shareSwapConfig: ComponentConfig = {
  componentName: "ShareSwap",
  importPath: "@/components/snap-cn/share-swap",
  controls: {
    lead: { type: "text", default: "Share", label: "Lead" },
    first: { type: "text", default: "with teammates", label: "First ending" },
    second: { type: "text", default: "with the world", label: "Second ending" },
    iconFill: { type: "color", default: "#141414", label: "Pill fill" },
    iconColor: { type: "color", default: "#ffffff", label: "Glyph colour" },
    press: { type: "boolean", default: true, label: "Press the pill" },
    exit: { type: "boolean", default: true, label: "Close at the end" },
    holdFirst: {
      type: "number",
      default: 35.01,
      min: 5,
      max: 90,
      step: 1,
      label: "Hold first ending (frames)",
    },
    holdSecond: {
      type: "number",
      default: 11.25,
      min: 0,
      max: 90,
      step: 1,
      label: "Hold second ending (frames)",
    },
    mode: {
      type: "select",
      default: "light",
      options: ["light", "dark"],
      label: "Mode",
    },
    fontFamily: FONT_FAMILY_CONTROL,
    speed: {
      type: "number",
      default: 1,
      min: 0.25,
      max: 2,
      step: 0.05,
      label: "Speed",
    },
  },
  durationInFrames: 107,
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default shareSwapConfig;
