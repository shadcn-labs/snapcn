/**
 * Where a buyer came from: the first link that ever brought them and the last
 * one before they paid. Two 90-day first-party cookies, copied onto the Dodo
 * payment by `/api/checkout` and read back by the webhook, so a sale three
 * weeks after a tweet still names the tweet.
 *
 * Runs in the browser and on the server; only the functions that say so touch
 * `document`.
 */

/** The only host whose traffic is counted. Localhost and previews are not. */
export const PROD_HOST = "snapcn.dev";

export const FIRST_COOKIE = "x_src";
export const LAST_COOKIE = "x_last";
export const NOTRACK_COOKIE = "x_notrack";
/** The last few `?ref=` names, newest first, comma-separated. See `refsOf`. */
export const REF_COOKIE = "x_ref";

const DAY = 86_400;
const MAX = 120;

export type Touch = {
  source: string;
  medium?: string;
  campaign?: string;
  content?: string;
  referrer?: string;
  landing: string;
  /** YYYY-MM-DD */
  at: string;
};

const ALIASES = new Map([
  ["tw", "x"],
  ["twitter", "x"],
  ["li", "linkedin"],
  ["ph", "producthunt"],
  ["hn", "hackernews"],
]);

/** Our own `?ref=` buttons. They name a placement on this site, not a source. */
const PLACEMENTS = new Set([
  "sale_banner",
  "nudge",
  "mcp",
  "templates",
  "confirm",
]);

const HOSTS: [host: string, source: string][] = [
  ["t.co", "x"],
  ["x.com", "x"],
  ["twitter.com", "x"],
  ["github.com", "github"],
  ["news.ycombinator.com", "hackernews"],
  ["reddit.com", "reddit"],
  ["linkedin.com", "linkedin"],
  ["lnkd.in", "linkedin"],
  ["producthunt.com", "producthunt"],
  ["bing.com", "bing"],
  ["duckduckgo.com", "duckduckgo"],
  ["chatgpt.com", "chatgpt"],
  ["openai.com", "chatgpt"],
  ["perplexity.ai", "perplexity"],
  ["claude.ai", "claude"],
];

/** Ours, the checkout, and Google's sign-in: coming back is not a new touch. */
const NOT_A_SOURCE = [PROD_HOST, "dodopayments.com", "accounts.google.com"];

/** Sign-in hosts that are also real sources; see `rememberSource`. */
const SIGN_IN_HOSTS = ["github.com", "x.com", "twitter.com", "facebook.com"];

const under = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Whether a partner may not be called this: their link would be read as a
 * place ("x", "google") or as one of our own `?ref=`s, and every visit from
 * there would count as theirs.
 */
export function isTakenSource(name: string): boolean {
  return (
    PLACEMENTS.has(name) ||
    ALIASES.has(name) ||
    HOSTS.some(([, source]) => source === name) ||
    ["google", "direct", "welcome", "banner", "snapcn"].includes(name) ||
    // Links we ship in the CLI, the skills, the templates and Studio.
    /^(cli|skill|template|studio)s?([-_]|$)/.test(name)
  );
}

/** The touch this visit is, or null for a direct one. Pure. */
export function sourceOf(
  href: string,
  referrer: string,
  now: Date = new Date(),
): Touch | null {
  const url = new URL(href);
  const host = hostOf(referrer);
  if (
    host &&
    (host === hostOf(href) || NOT_A_SOURCE.some((d) => under(host, d)))
  ) {
    return null;
  }

  const param = (name: string) =>
    url.searchParams.get(name)?.trim().slice(0, MAX) || undefined;
  // `ref` first: newsletter and scheduling tools add their own `utm_source` to
  // every link, and must not take a partner's sale by doing it.
  const tag = ["ref", "utm_source", "via"]
    .map((name) => param(name)?.toLowerCase().slice(0, 80))
    .find((value) => value && !PLACEMENTS.has(value));
  const tagged = tag ? (ALIASES.get(tag) ?? tag) : null;
  const source =
    tagged ??
    (/^google\.[a-z.]+$/.test(host)
      ? "google"
      : (HOSTS.find(([domain]) => under(host, domain))?.[1] ?? host));
  if (!source) return null;

  return {
    source,
    medium: param("utm_medium") ?? (tagged ? undefined : "referral"),
    campaign: param("utm_campaign"),
    content: param("utm_content"),
    referrer: host || undefined,
    landing: url.pathname.slice(0, MAX),
    at: now.toISOString().slice(0, 10),
  };
}

/** What a partner's link name may look like (`lib/partners.ts`). */
export const REF_NAME = /^[a-z0-9][a-z0-9_-]{1,39}$/;

/**
 * The links that could be a partner's, newest first. Kept apart from the two
 * touches because partners are paid by it: a visit from Google next week must
 * not take the sale off them, and anyone may join and pick a name, so a
 * `utm_source` of the same name must not hand them one. A few and not one: the
 * browser cannot tell a partner's `?ref=` from a directory's, the server can.
 */
export function refsOf(cookie: string | undefined): string[] {
  let raw = cookie ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // not encoded, or not ours: the filter below decides
  }
  return raw
    .split(",")
    .filter((name) => REF_NAME.test(name))
    .slice(0, 3);
}

/** The cookie after this visit, or null when its URL names nobody. Pure. */
export function withRef(
  href: string,
  cookie: string | undefined,
): string | null {
  const name = new URL(href).searchParams.get("ref")?.trim().toLowerCase();
  if (!name || !REF_NAME.test(name) || isTakenSource(name)) return null;
  const before = refsOf(cookie).filter((n) => n !== name);
  return [name, ...before].slice(0, 3).join(",");
}

type Jar = { get(name: string): { value: string } | undefined };

/** A cookie is whatever the browser says it is: strings only, clamped. */
export function readTouch(jar: Jar, name: string): Partial<Touch> {
  const raw = jar.get(name)?.value;
  if (!raw) return {};
  try {
    // Next hands cookies over decoded, `document.cookie` does not.
    const value: unknown = JSON.parse(
      raw.startsWith("%") ? decodeURIComponent(raw) : raw,
    );
    if (!value || typeof value !== "object") return {};
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => typeof v === "string" && v)
        .map(([k, v]) => [k, (v as string).slice(0, MAX)]),
    );
  } catch {
    return {};
  }
}

const ATTRIBUTION_KEYS = [
  "source",
  "medium",
  "campaign",
  "referrer",
  "landing",
  "first_seen",
  "last_source",
  "last_medium",
  "last_campaign",
  "last_content",
  "country",
] as const;

/** Both touches as flat payment metadata. Absent fields are left out. */
export function attributionFrom(jar: Jar): Record<string, string> {
  const first = readTouch(jar, FIRST_COOKIE);
  const last = readTouch(jar, LAST_COOKIE);
  return defined({
    source: first.source,
    medium: first.medium,
    campaign: first.campaign,
    referrer: first.referrer,
    landing: first.landing,
    first_seen: first.at,
    last_source: last.source,
    last_medium: last.medium,
    last_campaign: last.campaign,
    last_content: last.content,
    ref: refsOf(jar.get(REF_COOKIE)?.value).join(","),
  });
}

/** The same keys, read back off a payment. */
export function attributionOf(
  metadata: Record<string, unknown>,
): Record<string, string> {
  return defined(
    Object.fromEntries(ATTRIBUTION_KEYS.map((k) => [k, metadata[k]])),
  );
}

function defined(values: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1] !== "",
    ),
  );
}

/** `email=` out of every URL in an event. */
export function scrubEmail(value: string): string {
  return value
    .replace(/([?&])email=[^&#\s]*&?/gi, "$1")
    .replace(/[?&](?=#|$)/, "");
}

// ─── Browser only ───────────────────────────────────────────────────────────

const browserJar: Jar = {
  get(name) {
    const hit = document.cookie
      .split("; ")
      .find((pair) => pair.startsWith(`${name}=`));
    return hit ? { value: hit.slice(name.length + 1) } : undefined;
  },
};

function setCookie(name: string, value: string, days: number): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is async and not in every browser
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${days * DAY}; Path=/; SameSite=Lax${secure}`;
}

/** Once per full page load, before analytics and whether or not it runs. */
export function rememberSource(): void {
  const refs = withRef(window.location.href, browserJar.get(REF_COOKIE)?.value);
  if (refs) setCookie(REF_COOKIE, refs, 90);
  let touch = sourceOf(window.location.href, document.referrer);
  // GitHub is a source and a sign-in button. Coming back from it to a tab that
  // was already here is the button, and must not replace the real last touch
  // moments before the payment.
  try {
    const back =
      sessionStorage.getItem("x_seen") &&
      touch?.medium === "referral" &&
      SIGN_IN_HOSTS.includes(touch.referrer ?? "");
    if (back) touch = null;
    sessionStorage.setItem("x_seen", "1");
  } catch {
    // no storage: at worst a sign-in counts as a touch
  }
  if (touch) setCookie(LAST_COOKIE, JSON.stringify(touch), 90);
  if (!browserJar.get(FIRST_COOKIE)) {
    const first: Touch = touch ?? {
      source: "direct",
      landing: window.location.pathname.slice(0, MAX),
      at: new Date().toISOString().slice(0, 10),
    };
    setCookie(FIRST_COOKIE, JSON.stringify(first), 90);
  }
}

/** Super-properties for every event. Null, so an old campaign is overwritten. */
export function touchProperties(): Record<string, string | null> {
  const first = readTouch(browserJar, FIRST_COOKIE);
  const last = readTouch(browserJar, LAST_COOKIE);
  return {
    first_source: first.source ?? null,
    first_medium: first.medium ?? null,
    first_campaign: first.campaign ?? null,
    first_referrer: first.referrer ?? null,
    last_source: last.source ?? null,
    last_campaign: last.campaign ?? null,
    last_content: last.content ?? null,
  };
}

/**
 * `?notrack=1` keeps this browser out of the numbers, `?notrack=0` puts it
 * back. The cookie is for the server, which cannot read localStorage.
 */
export function notTracked(): boolean {
  const param = new URLSearchParams(window.location.search).get("notrack");
  try {
    if (param === "1") localStorage.setItem(NOTRACK_COOKIE, "1");
    if (param === "0") localStorage.removeItem(NOTRACK_COOKIE);
  } catch {
    // the cookie alone still works
  }
  if (param === "1") setCookie(NOTRACK_COOKIE, "1", 365);
  if (param === "0") setCookie(NOTRACK_COOKIE, "", 0);
  if (param === "0") return false;
  let stored = false;
  try {
    stored = localStorage.getItem(NOTRACK_COOKIE) === "1";
  } catch {
    // same
  }
  return stored || browserJar.get(NOTRACK_COOKIE)?.value === "1";
}
