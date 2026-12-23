/**
 * The link between the cookies and the sale: does a checkout carry where the
 * buyer came from? Dodo drops what it does not understand without an error, so
 * a break here would only show as sales with no source.
 */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  jar: new Map<string, { value: string }>(),
  sent: [] as Array<Record<string, string>>,
  captured: [] as unknown[][],
}));

vi.mock("next/headers", () => ({ cookies: async () => h.jar }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => unknown) => fn(),
}));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/server/db", () => ({ isDbConfigured: true }));
vi.mock("@/lib/server/rate-limit", () => ({ checkRateLimit: () => true }));
vi.mock("@/lib/analytics-server", () => ({
  anonymousId: async () => "anon:1",
  captureServer: async (...args: unknown[]) => {
    h.captured.push(args);
  },
  distinctIdFromCookie: () => "browser_1",
}));
vi.mock("@/lib/server/dodo", () => ({
  DodoApiError: class extends Error {},
  dodoConfigured: () => true,
  createCheckout: async (o: { metadata: Record<string, string> }) => {
    h.sent.push(o.metadata);
    return { checkoutUrl: "https://checkout.dodopayments.com/s" };
  },
}));

import { POST } from "../route";

const buy = (host: string) =>
  POST(
    new Request(`https://${host}/api/checkout`, {
      method: "POST",
      headers: { host, "cf-ipcountry": "BR" },
      body: JSON.stringify({ product: "lifetime" }),
    }),
  );

beforeEach(() => {
  process.env.DODO_PRODUCT_LIFETIME = "pdt_1";
  h.sent.length = 0;
  h.captured.length = 0;
  h.jar = new Map([
    ["x_src", { value: '{"source":"x","landing":"/","at":"2026-12-01"}' }],
    ["x_last", { value: '{"source":"acme","medium":"partner"}' }],
    ["x_ref", { value: "zed%2Cacme" }],
  ]);
});

it("puts both touches and the browser on the payment", async () => {
  expect((await buy("snapcn.dev")).status).toBe(200);
  expect(h.sent[0]).toMatchObject({
    product: "lifetime",
    source: "x",
    first_seen: "2026-12-01",
    last_source: "acme",
    last_medium: "partner",
    ref: "zed,acme",
    visitor: "browser_1",
    country: "BR",
  });
  expect(h.captured[0].slice(0, 2)).toEqual([
    "checkout_redirected",
    "browser_1",
  ]);
});

it("counts neither localhost nor a ?notrack=1 browser", async () => {
  await buy("localhost");
  h.jar.set("x_notrack", { value: "1" });
  await buy("snapcn.dev");
  expect(h.captured).toHaveLength(0);
  expect(h.sent[1].notrack).toBe("1");
});
