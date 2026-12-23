"use client";

import type { CaptureResult } from "posthog-js";
import { useEffect } from "react";
import {
  disablePostHog,
  startPostHog,
  withPostHog,
} from "@/lib/posthog-client";
import {
  notTracked,
  PROD_HOST,
  rememberSource,
  scrubEmail,
  touchProperties,
} from "@/lib/source";

/**
 * Boots posthog-js.
 *
 * ## Why the ingest path is `/ingest` and not PostHog's own host
 *
 * This site's audience is frontend developers. Ad-blocker use in that group is
 * not the general population's — a direct `us.i.posthog.com` endpoint is on
 * every blocklist there is, and the traffic we would lose is exactly the
 * traffic we care most about measuring. `/ingest` is a same-origin rewrite (see
 * `next.config.ts`) so there is nothing third-party for a blocker to match.
 *
 * ## Why no manual pageview effect
 *
 * The usual App Router recipe pairs this provider with a `usePathname` +
 * `useSearchParams` effect that fires `$pageview` on every navigation. That
 * recipe predates `capture_pageview: "history_change"`, which makes the SDK
 * itself watch the History API and covers soft navigation without a component,
 * a Suspense boundary, or the double-fire that recipe is famous for.
 *
 * ## Why after `load`
 *
 * The SDK is imported once the page has loaded, not with it — see
 * `lib/posthog-client.ts`. `init` still sends the landing pageview (with its
 * URL and referrer) the moment it runs, and every event fired before then is
 * queued and sent after it.
 *
 * Not earlier, and this was measured (Oct 2026): starting it at the first idle
 * callback after hydration makes the 75KB download part of `load` — desktop
 * `load` went 0.2s → 1.2s, and the showcase carousel and rendered demos wait for
 * `load` — while on slow 4G hydration lands on `load` anyway, so PostHog started
 * no sooner. Starting the download at module evaluation was worse: 4G `load`
 * 2.7s → 5.1s.
 *
 * No React context provider: nothing reads PostHog through `usePostHog`, and
 * `posthog-js/react` was a second static import of the whole SDK.
 */
export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // A partner's page is addressed by its secret, and a partner checking their
    // sales is not a visitor. Nothing records either.
    if (window.location.pathname.startsWith("/partners")) {
      disablePostHog();
      return;
    }
    // First, and whatever happens below: a sale is attributed from these
    // cookies even when PostHog never loads.
    rememberSource();
    const skip = notTracked();
    // Dodo adds the buyer's email to its return URL. Gone before anything here
    // can record the address bar.
    const url = new URL(window.location.href);
    if (url.searchParams.has("email")) {
      url.searchParams.delete("email");
      window.history.replaceState(window.history.state, "", url);
    }

    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    // No key (a fork, a local checkout, a preview build) → no tracker, and every
    // `trackEvent` call downstream turns into a no-op rather than a crash.
    // Same for localhost, preview deployments and `?notrack=1`.
    if (
      !key ||
      skip ||
      window.location.hostname !== PROD_HOST ||
      looksLikeBot()
    ) {
      disablePostHog();
      return;
    }

    const boot = () =>
      startPostHog((posthog) =>
        posthog.init(key, {
          api_host: "/ingest",
          // Where the SDK sends people for the toolbar/debug links. The proxy above
          // only covers ingestion, so this has to be the real dashboard host.
          ui_host:
            process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.posthog.com",

          // App Router soft navigations, without a manual effect. See above.
          capture_pageview: "history_change",
          // Gives every pageview a duration, which is the only way to tell a docs
          // page that was read from one that was bounced off.
          capture_pageleave: true,

          // Anonymous visitors are counted as events but do not each mint a person
          // profile. On a marketing site that is the difference between a person
          // count that reflects our users and one that reflects our crawlers.
          // `identifyUser()` promotes someone the moment they sign in.
          person_profiles: "identified_only",

          // Unhandled errors and rejections, reported with the session that caused
          // them. Cheapest error monitoring that exists: one flag.
          capture_exceptions: true,

          // Session replay. For a product whose entire pitch is "look at how this
          // moves", watching one person fail to find the Customize panel is worth
          // more than a month of aggregate counts. Inputs are masked by default.
          //
          // Off at startup — it is turned on below, once the
          // page has loaded and gone idle. Starting it here put the recorder's 67KB
          // download and its snapshot of the entire page into the same second as
          // the hero, on every visit, and on a slow phone that second is several.
          // Pageviews, clicks and identify are untouched: only the recording waits.
          disable_session_recording: true,

          // `pnpm dev` would otherwise post local clicking-around into the same
          // project the conversion numbers are read from; the `PROD_HOST` check
          // above keeps every other host out.
          //
          // `loaded` runs before the first pageview, so that one carries the
          // source too.
          loaded: (ph) => {
            ph.register(touchProperties());
          },
          before_send: (event) => {
            // Error tracking is only worth reading if everything in it is
            // actionable. Three classes of noise are not — see `isNoise`.
            if (event?.event === "$exception" && isNoise(event)) return null;
            if (event) {
              for (const bag of [
                event.properties,
                event.$set,
                event.$set_once,
              ]) {
                for (const [k, v] of Object.entries(bag ?? {})) {
                  if (bag && typeof v === "string" && v.includes("email="))
                    bag[k] = scrubEmail(v);
                }
              }
            }
            return event;
          },
        }),
      );
    if (document.readyState === "complete") boot();
    else window.addEventListener("load", boot, { once: true });
    return () => window.removeEventListener("load", boot);
  }, []);

  // Session replay, after the page is up. `startSessionRecording()` with no
  // override still honours the project's sampling and triggers — this changes
  // when recording starts, never who is recorded.
  useEffect(() => {
    if (window.location.hostname !== PROD_HOST) return;
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idle = 0;
    const record = () =>
      withPostHog((posthog) => posthog.startSessionRecording());
    const start = () => {
      idle =
        w.requestIdleCallback?.(record, { timeout: 3000 }) ??
        window.setTimeout(record, 1000);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  return children;
}

/**
 * Browsers that are not people, kept out of the numbers entirely — no SDK
 * download, no pageview, no bounce.
 *
 * From 30 Sep 2026 a crawler drove a quarter of all sessions: one deep
 * component page per visit, 0s, ordinary Chrome 148–150 user agents through
 * proxies (so nothing server-side tells it apart), zh-CN, and a randomised
 * desktop screen that is nearly square (1271×1105, 1313×1190). Real desktop
 * monitors are 16:9, 16:10, 4:3 or 5:4; in six weeks of sessions not one
 * screen under 1.2:1 clicked anything or opened a second page.
 * `navigator.webdriver` and 800×600 are headless defaults.
 */
function looksLikeBot(): boolean {
  if (navigator.webdriver) return true;
  const { width, height } = window.screen;
  if (width === 800 && height === 600) return true;
  const desktop = window.matchMedia("(pointer: fine)").matches;
  const ratio = width / height;
  return desktop && width >= 1000 && ratio >= 1 && ratio < 1.2;
}

/**
 * Exceptions that are reported but are not bugs in this app.
 *
 * The weekly digest was 222 exceptions, and ~170 of them were these three. A
 * digest nobody can act on is a digest nobody opens, which costs us the real
 * errors sitting underneath.
 *
 * Each entry is dropped for a stated reason. Nothing goes in this list because
 * it is merely frequent.
 */
const NOISE = [
  // The browser telling us a ResizeObserver callback outlasted its frame. It
  // is a notification, not a failure: the observation is re-delivered on the
  // next frame and nothing is lost. Ours is rAF-deferred (see
  // showcase-carousel), but third-party widgets raise it too and we cannot fix
  // those.
  "ResizeObserver loop completed with undelivered notifications",
  "ResizeObserver loop limit exceeded",
  // posthog-js aborting its own request. The SDK already downgrades this to a
  // console warning internally; it only reaches error tracking because the
  // rejected fetch surfaces as an unhandled rejection, which
  // `capture_exceptions` picks up. An analytics beacon that did not arrive is
  // not an application error — and reporting it means a flaky network becomes
  // a wall of exceptions.
  "PostHog request timed out",
  // A <video> whose `src` changed or whose element was removed while the media
  // was still loading. That is the normal life of a lazy player and a
  // carousel: the user scrolls away mid-fetch and the browser abandons it.
  "The fetching process for the media resource was aborted",
] as const;

function isNoise(event: CaptureResult): boolean {
  const props = event.properties ?? {};
  const list = props.$exception_list;
  const messages: string[] = [
    typeof props.$exception_message === "string"
      ? props.$exception_message
      : "",
    ...(Array.isArray(list)
      ? list.map((e: { value?: unknown }) =>
          typeof e?.value === "string" ? e.value : "",
        )
      : []),
  ];
  return messages.some((m) => NOISE.some((n) => m.includes(n)));
}
