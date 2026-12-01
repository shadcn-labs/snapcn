import { loadFont } from "@remotion/google-fonts/Geist";
import type { ReactNode } from "react";
import {
  AbsoluteFill,
  Composition,
  Easing,
  Freeze,
  interpolate,
  registerRoot,
  Sequence,
  Series,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ClearView } from "@/registry/snap-cn-pro/clear-view";
import { DashboardTilt } from "@/registry/snap-cn-pro/dashboard-tilt";
import { GlowIntro } from "@/registry/snap-cn-pro/glow-intro";
import { SendGenerate } from "@/registry/snap-cn-pro/send-generate";

/**
 * X post 30 Nov, "Why do Claude videos look like PowerPoint?". One prompt, two results.
 *
 * Left is NOT a strawman: it's what a current Claude writes in raw Remotion from that prompt —
 * dark glow, gradient type, springs, blur-in, a glass dashboard card, a counter, a CTA. It looks
 * fine frame by frame; what gives it away is that every beat is the same centred fade-up on one
 * static camera, so it reads as slides. Right is the same four beats from snapcn Pro scenes.
 * Beats: intro 58 · ask 57 · dashboard 54 · overview 84 · outro 80 = 333f ≈ 11.1s @30fps.
 * Right-side scenes are only ones whose every visible word is a prop (CheckoutPush, UrlOutro,
 * HeroPan, ProductPanel bake in snapcn's mark or UI copy); SendGenerate gets a Relay mark.
 */
const { fontFamily } = loadFont();
const PROMPT = "Make a 10s launch video for Relay, payments for founders.";
const BLUE = "#1d6bff";
const BEATS = [58, 57, 54, 84, 80] as const;
const OUTRO_HOLD = 27;
const LEN = BEATS.reduce((a, b) => a + b, 0);
const ASK = "Invoice Acme for $1,200";
// Stand-in logo for the fictional product, so no scene shows snapcn's mark.
const MARK_SVG = `<rect width="64" height="64" rx="16" fill="${BLUE}"/><path d="M20 32h20M32 22l10 10-10 10" stroke="white" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const RelayMark = () => <svg viewBox="0 0 64 64" width={64} height={64} dangerouslySetInnerHTML={{ __html: MARK_SVG }} />;
// Pro scenes are authored at 1280×720; both panels use that canvas, scaled to 936×527.
const CW = 1280;
const CH = 720;
const PW = 936;
const PH = (PW * 9) / 16;

const Panel = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      width: PW,
      height: PH,
      overflow: "hidden",
      borderRadius: 16,
      position: "relative",
      boxShadow: "0 0 0 1px #27272a",
    }}
  >
    <div
      style={{
        width: CW,
        height: CH,
        transform: `scale(${PW / CW})`,
        transformOrigin: "top left",
        position: "absolute",
      }}
    >
      {children}
    </div>
  </div>
);

// ---------- Left: Claude + raw Remotion ----------

const useIn = (delay: number, damping = 14) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: f - delay, fps, config: { damping } });
};

/** The one move Claude reaches for every time: blur + fade + rise. */
const FadeUp = ({ delay = 0, children }: { delay?: number; children: ReactNode }) => {
  const p = useIn(delay);
  return (
    <div
      style={{
        opacity: p,
        transform: `translateY(${(1 - p) * 30}px)`,
        filter: `blur(${(1 - p) * 8}px)`,
      }}
    >
      {children}
    </div>
  );
};

const Stage = ({ children }: { children: ReactNode }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at 50% ${40 + Math.sin(f / 30) * 4}%, #1d3a8a55, #0a0a0b 60%)`,
        alignItems: "center",
        justifyContent: "center",
        fontFamily,
        color: "#fafafa",
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(#ffffff08 1px, transparent 1px), linear-gradient(90deg, #ffffff08 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse at center, black, transparent 70%)",
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

const LeftIntro = () => (
  <Stage>
    <div style={{ textAlign: "center" }}>
      <FadeUp>
        <span style={{ fontSize: 22, padding: "8px 18px", borderRadius: 99, border: "1px solid #ffffff22", background: "#ffffff0a", color: "#a1a1aa" }}>
          ✦ Introducing
        </span>
      </FadeUp>
      <FadeUp delay={8}>
        <div style={{ fontSize: 150, fontWeight: 700, letterSpacing: -6, marginTop: 18, background: "linear-gradient(180deg, #fff, #93b4ff)", WebkitBackgroundClip: "text", color: "transparent" }}>
          Relay
        </div>
      </FadeUp>
      <FadeUp delay={18}>
        <div style={{ fontSize: 34, color: "#a1a1aa" }}>Payments, built for founders.</div>
      </FadeUp>
    </div>
  </Stage>
);

const LeftDashboard = () => {
  const f = useCurrentFrame();
  const total = Math.round(interpolate(f, [8, 44], [0, 48920], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }));
  const rows = [
    ["Acme Inc.", "$1,200.00"],
    ["Northwind", "$860.00"],
    ["Lumen Labs", "$2,400.00"],
  ];
  return (
    <Stage>
      <FadeUp>
        <div style={{ width: 820, borderRadius: 24, padding: 36, background: "#ffffff0d", border: "1px solid #ffffff1a", boxShadow: "0 30px 80px #0008" }}>
          <div style={{ color: "#a1a1aa", fontSize: 22 }}>Total volume</div>
          <div style={{ fontSize: 72, fontWeight: 700, letterSpacing: -2 }}>${total.toLocaleString("en-US")}</div>
          {rows.map(([n, v], i) => (
            <FadeUp key={n} delay={10 + i * 5}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, padding: "16px 0", borderTop: "1px solid #ffffff14" }}>
                <span>{n}</span>
                <span style={{ color: "#4ade80" }}>{v}</span>
              </div>
            </FadeUp>
          ))}
        </div>
      </FadeUp>
    </Stage>
  );
};

const LeftAsk = () => {
  const f = useCurrentFrame();
  const typed = ASK.slice(0, Math.max(0, Math.floor((f - 8) / 1.2)));
  const sent = useIn(40, 12);
  return (
    <Stage>
      <FadeUp>
        <div style={{ width: 860, display: "flex", alignItems: "center", gap: 16, padding: "22px 22px 22px 34px", borderRadius: 28, background: "#ffffff0d", border: "1px solid #ffffff1f", boxShadow: "0 30px 80px #0008", fontSize: 34 }}>
          <span style={{ flex: 1, color: typed ? "#fafafa" : "#71717a" }}>{typed || "Ask Relay…"}</span>
          <div style={{ width: 64, height: 64, borderRadius: 99, background: BLUE, display: "grid", placeItems: "center", fontSize: 30, transform: `scale(${1 - sent * 0.15 + sent * 0.15})`, boxShadow: `0 0 ${40 * sent}px ${BLUE}` }}>↑</div>
        </div>
      </FadeUp>
    </Stage>
  );
};

const LeftOverview = () => (
  <Stage>
    <div style={{ textAlign: "center" }}>
      <FadeUp>
        <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: -2 }}>Every payment, one clear view.</div>
      </FadeUp>
      <div style={{ display: "flex", gap: 20, justifyContent: "center", marginTop: 40 }}>
        {[["Paid", "$48.9k"], ["Pending", "$6.2k"], ["Overdue", "$0"]].map(([k, v], i) => (
          <FadeUp key={k} delay={10 + i * 6}>
            <div style={{ width: 220, padding: 24, borderRadius: 20, background: "#ffffff0d", border: "1px solid #ffffff1a", textAlign: "left" }}>
              <div style={{ color: "#a1a1aa", fontSize: 22 }}>{k}</div>
              <div style={{ fontSize: 44, fontWeight: 700 }}>{v}</div>
            </div>
          </FadeUp>
        ))}
      </div>
    </div>
  </Stage>
);

const LeftOutro = () => {
  const f = useCurrentFrame();
  const pulse = 1 + Math.sin(f / 8) * 0.02;
  return (
    <Stage>
      <div style={{ textAlign: "center" }}>
        <FadeUp>
          <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: -3 }}>Get paid faster.</div>
        </FadeUp>
        <FadeUp delay={12}>
          <div style={{ display: "inline-block", marginTop: 36, fontSize: 34, fontWeight: 600, padding: "20px 44px", borderRadius: 99, background: BLUE, transform: `scale(${pulse})`, boxShadow: `0 10px 40px ${BLUE}88` }}>
            Start free at relay.so →
          </div>
        </FadeUp>
      </div>
    </Stage>
  );
};

/** Each beat cross-fades into the next — the slide-deck transition. */
const Fade = ({ len, children }: { len: number; children: ReactNode }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 8, len - 8, len], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o, background: "#0a0a0b" }}>{children}</AbsoluteFill>;
};

const ClaudeAlone = () => (
  <AbsoluteFill style={{ background: "#0a0a0b" }}>
    <Series>
      {[LeftIntro, LeftAsk, LeftDashboard, LeftOverview, LeftOutro].map((Beat, i) => (
        <Series.Sequence key={i} durationInFrames={BEATS[i]}>
          <Fade len={BEATS[i]}><Beat /></Fade>
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

// ---------- Right: Claude + snapcn Pro ----------

const WithSnapcn = () => (
  <Series>
    <Series.Sequence durationInFrames={BEATS[0]}>
      <GlowIntro lead="Meet" name="Relay" mode="dark" accent={BLUE} />
    </Series.Sequence>
    <Series.Sequence durationInFrames={BEATS[1]}>
      <SendGenerate text={ASK} label="Drafting invoice…" chipLabel="Relay" logo={<RelayMark />} />
    </Series.Sequence>
    <Series.Sequence durationInFrames={BEATS[2]}>
      <DashboardTilt product="Relay" accent={BLUE} mode="dark" />
    </Series.Sequence>
    <Series.Sequence durationInFrames={BEATS[3]}>
      <ClearView speed={2} headline="Every payment, one clear view" answer="Here’s yours" accent={BLUE} mode="dark" />
    </Series.Sequence>
    <Series.Sequence durationInFrames={BEATS[4]}>
      {/* Bookend on the intro scene (CaretLockup read too small on a phone). GlowIntro zooms out after
          it lands, so hold it at OUTRO_HOLD, the frame the URL is fully typed and still big. */}
      <Sequence durationInFrames={OUTRO_HOLD}>
        <GlowIntro lead="Try" name="relay.so" dot="" mode="dark" accent={BLUE} />
      </Sequence>
      <Sequence from={OUTRO_HOLD}>
        <Freeze frame={OUTRO_HOLD}>
          <GlowIntro lead="Try" name="relay.so" dot="" mode="dark" accent={BLUE} />
        </Freeze>
      </Sequence>
    </Series.Sequence>
  </Series>
);

// ---------- Frame ----------

const Label = ({ children, accent }: { children: ReactNode; accent?: boolean }) => (
  <div style={{ fontFamily, fontSize: 44, fontWeight: 700, color: accent ? "#fafafa" : "#71717a", height: 76, display: "flex", alignItems: "center", gap: 14 }}>
    {children}
  </div>
);

export const XSplitNov30 = () => (
  <AbsoluteFill style={{ background: "#0a0a0b", alignItems: "center", justifyContent: "center", gap: 40 }}>
    <div style={{ fontFamily, fontSize: 36, color: "#d4d4d8", padding: "18px 34px", borderRadius: 18, background: "#18181b", border: "1px solid #27272a" }}>
      <span style={{ color: "#71717a" }}>Same prompt: </span>“{PROMPT}”
    </div>
    <div style={{ display: "flex", gap: 16 }}>
      <div>
        <Label>Claude + Remotion</Label>
        <Panel><ClaudeAlone /></Panel>
      </div>
      <div>
        <Label accent>
          Claude + Remotion + <span style={{ color: BLUE }}>snapcn</span>
        </Label>
        <Panel><WithSnapcn /></Panel>
      </div>
    </div>
  </AbsoluteFill>
);

registerRoot(() => (
  <Composition id="XSplitNov30" component={XSplitNov30} durationInFrames={LEN} fps={30} width={1920} height={1080} />
));
