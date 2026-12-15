import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";

/** 69 frames: placeholder hold, two whole words, key-by-key typing, a 17-frame hold. */
export const promptCloseupConfig: ComponentConfig = {
  componentName: "PromptCloseup",
  importPath: "@/components/snap-cn/prompt-closeup",
  controls: {
    prompt: {
      type: "text",
      default: "Make a video of my trip",
      label: "Prompt",
    },
    placeholder: {
      type: "text",
      default: "Message snapcn",
      label: "Placeholder",
    },
    typingSpeed: {
      type: "number",
      default: 16.67,
      min: 4,
      max: 40,
      step: 0.5,
      label: "Keys / second",
    },
    wordsAtOnce: {
      type: "number",
      default: 2,
      min: 0,
      max: 6,
      step: 1,
      label: "Whole words first",
    },
    startDelay: {
      type: "number",
      default: 7,
      min: 0,
      max: 60,
      step: 1,
      label: "Start delay (frames)",
    },
    endHold: {
      type: "number",
      default: 17,
      min: 0,
      max: 90,
      step: 1,
      label: "End hold (frames)",
    },
    zoom: {
      type: "number",
      default: 1,
      min: 0.5,
      max: 1.5,
      step: 0.05,
      label: "Zoom",
    },
    showPlus: { type: "boolean", default: true, label: "Plus button" },
    showMic: { type: "boolean", default: true, label: "Microphone" },
    sendStyle: {
      type: "select",
      default: "solid",
      options: ["solid", "outline"],
      label: "Send button",
    },
    caretColor: { type: "color", default: "#141414", label: "Caret" },
    mode: {
      type: "select",
      default: "light",
      options: ["light", "dark"],
      label: "Theme",
    },
    fontFamily: FONT_FAMILY_CONTROL,
  },
  // promptCloseupDuration(): last key (frame 51 for the default prompt) + END_HOLD 17 + 1.
  durationInFrames: 69,
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default promptCloseupConfig;
