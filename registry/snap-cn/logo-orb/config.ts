import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";
import { logoOrbDuration } from "./data";

/** 121 frames: the mark pops, spins, slides left and the name lands beside it. */
export const logoOrbConfig: ComponentConfig = {
  componentName: "LogoOrb",
  importPath: "@/components/snap-cn/logo-orb",
  controls: {
    name: { type: "text", default: "snapcn", label: "Name" },
    mark: {
      type: "select",
      default: "logo",
      options: ["logo", "orb"],
      label: "Mark",
    },
    markSrc: {
      type: "image",
      // Empty = the built-in mark above. A brand kit's logo lands here.
      default: "",
      label: "Logo image",
      brand: "logo",
    },
    markColor: { type: "color", default: "#1d6bff", label: "Mark colour" },
    highlight: { type: "boolean", default: true, label: "Orb highlight" },
    reveal: {
      type: "select",
      default: "cut",
      options: ["cut", "fade"],
      label: "Word reveal",
    },
    wordDelay: {
      type: "number",
      default: 4,
      min: 1,
      max: 20,
      step: 1,
      label: "Frames between words",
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
  durationInFrames: logoOrbDuration(),
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default logoOrbConfig;
