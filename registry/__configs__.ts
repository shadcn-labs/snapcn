import { type ComponentConfig, SHARED_CONTROLS } from "@/lib/customizer-config";
import { agentStepsConfig } from "@/registry/snap-cn/agent-steps/config";
import { announceTitleConfig } from "@/registry/snap-cn/announce-title/config";
import { answerHighlightConfig } from "@/registry/snap-cn/answer-highlight/config";
import { answerStreamConfig } from "@/registry/snap-cn/answer-stream/config";
import { blockWordmarkConfig } from "@/registry/snap-cn/block-wordmark/config";
import { bloomLockupConfig } from "@/registry/snap-cn/bloom-lockup/config";
import { brandWheelConfig } from "@/registry/snap-cn/brand-wheel/config";
import { brushLetteringConfig } from "@/registry/snap-cn/brush-lettering/config";
import { buildCollageConfig } from "@/registry/snap-cn/build-collage/config";
import { buttonPressConfig } from "@/registry/snap-cn/button-press/config";
import { captureRevealConfig } from "@/registry/snap-cn/capture-reveal/config";
import { cardRailConfig } from "@/registry/snap-cn/card-rail/config";
import { channelThreadConfig } from "@/registry/snap-cn/channel-thread/config";
import { chatPublishConfig } from "@/registry/snap-cn/chat-publish/config";
import { checkCycleConfig } from "@/registry/snap-cn/check-cycle/config";
import { chromaTrailConfig } from "@/registry/snap-cn/chroma-trail/config";
import { clickTypeConfig } from "@/registry/snap-cn/click-type/config";
import { countGridConfig } from "@/registry/snap-cn/count-grid/config";
import { cursorTrackConfig } from "@/registry/snap-cn/cursor-track/config";
import { cutLockupConfig } from "@/registry/snap-cn/cut-lockup/config";
import { dotBloomConfig } from "@/registry/snap-cn/dot-bloom/config";
import { dropLineConfig } from "@/registry/snap-cn/drop-line/config";
import { followerRushConfig } from "@/registry/snap-cn/follower-rush/config";
import { fontShuffleConfig } from "@/registry/snap-cn/font-shuffle/config";
import { gatherLockupConfig } from "@/registry/snap-cn/gather-lockup/config";
import { helloZoomConfig } from "@/registry/snap-cn/hello-zoom/config";
import { heroLaunchConfig } from "@/registry/snap-cn/hero-launch/config";
import { karaokeCaptionsConfig } from "@/registry/snap-cn/karaoke-captions/config";
import { laptopFrameConfig } from "@/registry/snap-cn/laptop-frame/config";
import { logoAssembleConfig } from "@/registry/snap-cn/logo-assemble/config";
import { logoCollapseConfig } from "@/registry/snap-cn/logo-collapse/config";
import { logoDriftConfig } from "@/registry/snap-cn/logo-drift/config";
import { logoFlickerConfig } from "@/registry/snap-cn/logo-flicker/config";
import { logoOrbConfig } from "@/registry/snap-cn/logo-orb/config";
import { mcpConnectConfig } from "@/registry/snap-cn/mcp-connect/config";
import { moodboardRevealConfig } from "@/registry/snap-cn/moodboard-reveal/config";
import { orbSwarmConfig } from "@/registry/snap-cn/orb-swarm/config";
import { orbitGalleryConfig } from "@/registry/snap-cn/orbit-gallery/config";
import { phoneFrameConfig } from "@/registry/snap-cn/phone-frame/config";
import { phoneStackConfig } from "@/registry/snap-cn/phone-stack/config";
import { photoCarouselConfig } from "@/registry/snap-cn/photo-carousel/config";
import { portalIntroConfig } from "@/registry/snap-cn/portal-intro/config";
import { promptCloseupConfig } from "@/registry/snap-cn/prompt-closeup/config";
import { promptMarkConfig } from "@/registry/snap-cn/prompt-mark/config";
import { promptMontageConfig } from "@/registry/snap-cn/prompt-montage/config";
import { promptSendConfig } from "@/registry/snap-cn/prompt-send/config";
import { promptZoomConfig } from "@/registry/snap-cn/prompt-zoom/config";
import { punchLinesConfig } from "@/registry/snap-cn/punch-lines/config";
import { reelCollageConfig } from "@/registry/snap-cn/reel-collage/config";
import { reelWallConfig } from "@/registry/snap-cn/reel-wall/config";
import { rosterGrantConfig } from "@/registry/snap-cn/roster-grant/config";
import { screenRecordingConfig } from "@/registry/snap-cn/screen-recording/config";
import { searchTypingConfig } from "@/registry/snap-cn/search-typing/config";
import { sequencerAppConfig } from "@/registry/snap-cn/sequencer-app/config";
import { shareSwapConfig } from "@/registry/snap-cn/share-swap/config";
import { skyLockupConfig } from "@/registry/snap-cn/sky-lockup/config";
import { specSweepConfig } from "@/registry/snap-cn/spec-sweep/config";
import { statusCycleConfig } from "@/registry/snap-cn/status-cycle/config";
import { terminalSimulatorConfig } from "@/registry/snap-cn/terminal-simulator/config";
import { textBuildConfig } from "@/registry/snap-cn/text-build/config";
import { textHighlightConfig } from "@/registry/snap-cn/text-highlight/config";
import { textRevealConfig } from "@/registry/snap-cn/text-reveal/config";
import { textRewriteConfig } from "@/registry/snap-cn/text-rewrite/config";
import { textSelectConfig } from "@/registry/snap-cn/text-select/config";
import { textSwapConfig } from "@/registry/snap-cn/text-swap/config";
import { textSwellConfig } from "@/registry/snap-cn/text-swell/config";
import { titleSweepConfig } from "@/registry/snap-cn/title-sweep/config";
import { wordCaptionsConfig } from "@/registry/snap-cn/word-captions/config";
import { wordFlipConfig } from "@/registry/snap-cn/word-flip/config";
import { wordGatherConfig } from "@/registry/snap-cn/word-gather/config";
import { wordWheelConfig } from "@/registry/snap-cn/word-wheel/config";
import { wordmarkCutConfig } from "@/registry/snap-cn/wordmark-cut/config";
import { typeMorphConfig } from "./snap-cn/type-morph/config";

/**
 * Every component's customizer config, and nothing else.
 *
 * Split out of `__index__.tsx` because of what importing that file costs: it
 * pairs each config with its scene component, so a module that only needed to
 * know a component's *controls* pulled all 22 scenes and the whole of Remotion
 * into its bundle. The docs preview did exactly that, on every component page.
 *
 * The two passes below mutate these objects in place, and `__index__.tsx` holds
 * the same references — so a config is identical whichever side you reach it
 * from, and there is one place that decides what a control is.
 */
export const CONFIGS: Record<string, ComponentConfig> = {
  "mcp-connect": mcpConnectConfig,
  "brush-lettering": brushLetteringConfig,
  "photo-carousel": photoCarouselConfig,
  "chroma-trail": chromaTrailConfig,
  "logo-orb": logoOrbConfig,
  "share-swap": shareSwapConfig,
  "prompt-montage": promptMontageConfig,
  "prompt-closeup": promptCloseupConfig,
  "build-collage": buildCollageConfig,
  "chat-publish": chatPublishConfig,
  "sequencer-app": sequencerAppConfig,
  "agent-steps": agentStepsConfig,
  "announce-title": announceTitleConfig,
  "answer-highlight": answerHighlightConfig,
  "answer-stream": answerStreamConfig,
  "block-wordmark": blockWordmarkConfig,
  "count-grid": countGridConfig,
  "cursor-track": cursorTrackConfig,
  "follower-rush": followerRushConfig,
  "hero-launch": heroLaunchConfig,
  "type-morph": typeMorphConfig,
  "karaoke-captions": karaokeCaptionsConfig,
  "laptop-frame": laptopFrameConfig,
  "logo-assemble": logoAssembleConfig,
  "logo-drift": logoDriftConfig,
  "logo-flicker": logoFlickerConfig,
  "moodboard-reveal": moodboardRevealConfig,
  "orbit-gallery": orbitGalleryConfig,
  "phone-frame": phoneFrameConfig,
  "phone-stack": phoneStackConfig,
  "prompt-send": promptSendConfig,
  "prompt-mark": promptMarkConfig,
  "prompt-zoom": promptZoomConfig,
  "punch-lines": punchLinesConfig,
  "reel-collage": reelCollageConfig,
  "reel-wall": reelWallConfig,
  "roster-grant": rosterGrantConfig,
  "screen-recording": screenRecordingConfig,
  "search-typing": searchTypingConfig,
  "status-cycle": statusCycleConfig,
  "terminal-simulator": terminalSimulatorConfig,
  "text-build": textBuildConfig,
  "channel-thread": channelThreadConfig,
  "card-rail": cardRailConfig,
  "logo-collapse": logoCollapseConfig,
  "word-gather": wordGatherConfig,
  "portal-intro": portalIntroConfig,
  "dot-bloom": dotBloomConfig,
  "bloom-lockup": bloomLockupConfig,
  "cut-lockup": cutLockupConfig,
  "gather-lockup": gatherLockupConfig,
  "sky-lockup": skyLockupConfig,
  "hello-zoom": helloZoomConfig,
  "spec-sweep": specSweepConfig,
  "drop-line": dropLineConfig,
  "title-sweep": titleSweepConfig,
  "orb-swarm": orbSwarmConfig,
  "word-wheel": wordWheelConfig,
  "brand-wheel": brandWheelConfig,
  "capture-reveal": captureRevealConfig,
  "font-shuffle": fontShuffleConfig,
  "button-press": buttonPressConfig,
  "click-type": clickTypeConfig,
  "check-cycle": checkCycleConfig,
  "text-highlight": textHighlightConfig,
  "text-reveal": textRevealConfig,
  "text-rewrite": textRewriteConfig,
  "text-select": textSelectConfig,
  "text-swap": textSwapConfig,
  "text-swell": textSwellConfig,
  "word-captions": wordCaptionsConfig,
  "word-flip": wordFlipConfig,
  "wordmark-cut": wordmarkCutConfig,
};

// Append the shared controls (e.g. `speed`) to every component config so
// every animation in the customizer exposes the same baseline knobs.
for (const config of Object.values(CONFIGS)) {
  config.controls = { ...config.controls, ...SHARED_CONTROLS };
}

// These components schedule a payoff (a count-up landing on its target, a
// scripted flow reaching its end state, a reveal whose last elements enter at
// a fixed late frame) against the shared speed-scaled clock. A speed < 1 would
// stall the timeline short of that payoff, so the customizer caps their
// `speed` knob at a minimum of 1. Reassigning the existing key keeps its order.
const MIN_SPEED_ONE = [
  "follower-rush",
  // The tagline finishes draining to white at frame 147 of 170; under speed < 1
  // the line never reaches its resting colour inside the composition.
  "announce-title",
  "terminal-simulator",
  // The notch notification lands "connected" at frame 120 of 240; under
  // speed < 1 that beat never arrives inside the composition.
  "laptop-frame",
  // The hero landing is the last beat (frame 108–150); under speed < 1 the
  // montage never reaches it inside the composition.
  "moodboard-reveal",
  // The logo + brand name land in the last beat; under speed < 1 they never
  // arrive inside the composition.
  "logo-assemble",
  "logo-flicker",
  // The letters only resolve from frame 94, and the last swap lands at ~109 of
  // 150; under speed < 1 the wordmark never stops being blocks.
  "block-wordmark",
  "text-build",
  "text-swell",
  "karaoke-captions",
  "word-captions",
  // The payoff is the finished sentence and the beat that follows it. Under
  // speed < 1 the last characters never land inside durationInFrames.
  "search-typing",
  // The last chip arrives at frame 115 of 150 and its step settles by ~124;
  // under speed < 1 act 2 never finishes inside the composition.
  "status-cycle",
  // The result chip lands at frame ~145 of 160; under speed < 1 the log never
  // resolves into an answer inside the composition.
  "agent-steps",
  // The picked word lands in the last beat; under speed < 1 the answer never
  // resolves into an emphasis inside the composition.
  "answer-highlight",
  // Both screen components report a `durationInFrames` COMPUTED from their own
  // demo track at speed 1 — the camera's pull-back at frame 96 of 139, the
  // second click at 72 of 132. Under speed < 1 the clock never reaches either
  // inside that same length, so the preview stops on a shot mid-move.
  "screen-recording",
  "cursor-track",
  // The collage lands at frame ~76 of 96; under speed < 1 it is still
  // blooming when the composition ends.
  "reel-collage",
];
for (const name of MIN_SPEED_ONE) {
  const config = CONFIGS[name];
  if (config) {
    config.controls.speed = {
      type: "number",
      default: 1,
      min: 1,
      max: 4,
      step: 0.25,
      label: "Speed",
    };
  }
}
