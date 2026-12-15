import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";

/** 81 frames: 37 on the sequencer writing its pattern, a hard cut, 44 on the app around it. */
export const sequencerAppConfig: ComponentConfig = {
  componentName: "SequencerApp",
  importPath: "@/components/snap-cn/sequencer-app",
  controls: {
    shot: {
      type: "select",
      default: "both",
      options: ["both", "closeup", "window"],
      label: "Shot",
    },
    bpm: {
      type: "number",
      default: 92,
      min: 60,
      max: 180,
      step: 1,
      label: "BPM",
    },
    swing: {
      type: "number",
      default: 62,
      min: 50,
      max: 75,
      step: 1,
      label: "Swing %",
    },
    playheadSpeed: {
      type: "number",
      default: 2.1906,
      min: 0.5,
      max: 6,
      step: 0.1,
      label: "Playhead (steps/s)",
    },
    headerLeft: {
      type: "text",
      default: "DILLA FEEL / ON",
      label: "Header left",
    },
    headerCenter: { type: "text", default: "SEQ A01", label: "Header centre" },
    headerRight: {
      type: "text",
      default: "AUDIO: STANDBY",
      label: "Header right",
    },
    status: { type: "text", default: "READY", label: "Status" },
    bar: { type: "text", default: "BAR 01 / 01", label: "Bar" },
    deviceLabel: {
      type: "text",
      default: "POCKET TIME",
      label: "Device label",
    },
    deviceName: { type: "text", default: "DT–96", label: "Device name" },
    appTitle: { type: "text", default: "Synthesizer demo", label: "App title" },
    appBadge: { type: "text", default: "Public", label: "Title badge" },
    shareLabel: { type: "text", default: "Share", label: "Share button" },
    userName: { type: "text", default: "Maya Gao", label: "User" },
    userAvatarSrc: { type: "image", default: "", label: "User avatar" },
    markSrc: {
      type: "image",
      // Empty = the snapcn mark on the assistant's avatar. A brand kit's logo lands here.
      default: "",
      label: "Assistant mark",
      brand: "logo",
    },
    mode: {
      type: "select",
      default: "light",
      options: ["light", "dark"],
      label: "Theme",
    },
    fontFamily: FONT_FAMILY_CONTROL,
  },
  // `CLOSEUP_FRAMES + WINDOW_FRAMES`.
  durationInFrames: 81,
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default sequencerAppConfig;
