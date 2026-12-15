import { type ComponentConfig, FPS, H, W } from "@/lib/customizer-config";
import { DEFAULT_SHOTS } from "./data";

/** Two shots, cut hard: the ARR dashboard (45 frames), then the mountain trip (61). */
export const promptMontageConfig: ComponentConfig = {
  componentName: "PromptMontage",
  importPath: "@/components/snap-cn/prompt-montage",
  controls: {
    speed: {
      type: "number",
      default: 1,
      min: 0.25,
      max: 2,
      step: 0.05,
      label: "Speed",
    },
    typeSpeed: {
      type: "number",
      default: 1.5,
      min: 0.5,
      max: 4,
      step: 0.1,
      label: "Frames per letter",
    },
    showCode: { type: "boolean", default: true, label: "Code backdrop" },
    mode: {
      type: "select",
      default: "light",
      options: ["light", "dark"],
      label: "Mode",
    },
  },
  durationInFrames: DEFAULT_SHOTS.reduce((n, s) => n + (s.duration ?? 50), 0),
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default promptMontageConfig;
