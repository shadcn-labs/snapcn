import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";

/**
 * 145 frames at the default timing: pull-back, swirl, fold into "Building",
 * drift, swirl out. `pullBack` / `foldAt` / `hold` change the length; use
 * `buildCollageDuration()` from the component for the matching
 * `durationInFrames`.
 */
export const buildCollageConfig: ComponentConfig = {
  componentName: "BuildCollage",
  importPath: "@/components/snap-cn/build-collage",
  controls: {
    prompt: {
      type: "text",
      default: "Make a video of my trip",
      label: "Prompt",
    },
    status: { type: "text", default: "Building", label: "Status" },
    markSrc: {
      type: "image",
      // Empty = the snapcn mark. A brand kit's logo lands here.
      default: "",
      label: "Mark",
      brand: "logo",
    },
    accent: {
      type: "color",
      default: "#1d6bff",
      label: "Accent",
      brand: "accent",
    },
    drift: {
      type: "number",
      default: 1,
      min: 0,
      max: 1.5,
      step: 0.05,
      label: "Drift",
    },
    showCode: { type: "boolean", default: true, label: "Code backdrop" },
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
  durationInFrames: 145,
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default buildCollageConfig;
