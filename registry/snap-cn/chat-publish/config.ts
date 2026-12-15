import {
  type ComponentConfig,
  FONT_FAMILY_CONTROL,
  FPS,
  H,
  W,
} from "@/lib/customizer-config";

/** 73 frames: the reply lands, the card rises under it, Publish is pressed, the page leaves. */
export const chatPublishConfig: ComponentConfig = {
  componentName: "ChatPublish",
  importPath: "@/components/snap-cn/chat-publish",
  controls: {
    message: {
      type: "text",
      default: "Your trip video is built.\nPublish it when you’re ready.",
      label: "Message",
    },
    title: { type: "text", default: "Videos", label: "Card title" },
    buttonLabel: { type: "text", default: "Publish", label: "Button" },
    markSrc: {
      type: "image",
      // Empty = the snapcn mark. A brand kit's logo lands here.
      default: "",
      label: "Mark",
      brand: "logo",
    },
    preview: {
      type: "image",
      default: "https://media.snapcn.dev/demos/showcase/stock-906.webp",
      label: "Preview",
    },
    previewChrome: {
      type: "select",
      default: "video",
      options: ["video", "none"],
      label: "Preview chrome",
    },
    press: { type: "boolean", default: true, label: "Press the button" },
    pressAt: {
      type: "number",
      default: 43,
      min: 24,
      max: 90,
      step: 1,
      label: "Press at (frame)",
    },
    scroll: {
      type: "number",
      default: 446.72,
      min: 0,
      max: 700,
      step: 1,
      label: "Scroll (px at 720p)",
    },
    exit: { type: "boolean", default: true, label: "Scroll out after" },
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
  durationInFrames: 73,
  fps: FPS,
  compositionWidth: W,
  compositionHeight: H,
};

export default chatPublishConfig;
