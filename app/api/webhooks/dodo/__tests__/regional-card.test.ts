/**
 * A regional (PPP) price paid with a foreign card is granted, never refunded.
 * The auto-refund was removed 2026-12-05: a paying buyer is never turned away.
 *
 * Run with:  pnpm vitest run app/api/webhooks/dodo/__tests__
 */

import { createHmac, randomBytes } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  grants: [] as Array<{ plan: string; status: string }>,
  row: null as null | Record<string, unknown>,
}));

vi.mock("@/lib/analytics-server", () => ({ captureServer: async () => {} }));
vi.mock("@/lib/server/db", () => ({ isDbConfigured: true }));
vi.mock("@/lib/server/entitlements", () => ({
  activatePlan: async (a: { plan: string; status: string }) => {
    h.grants.push({ plan: a.plan, status: a.status });
  },
  billingFor: async () => h.row,
  userIdForEmail: async () => "user_1",
}));
vi.mock("@/lib/server/email", () => ({
  sendEmail: async () => true,
  proReadyEmail: () => ({}),
  paymentFailedEmail: () => ({}),
}));

import { POST } from "@/app/api/webhooks/dodo/route";

const SECRET = `whsec_${randomBytes(32).toString("base64")}`;

function signed(body: unknown): Request {
  const raw = JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000);
  const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const sig = createHmac("sha256", key)
    .update(`msg_1.${ts}.${raw}`)
    .digest("base64");
  return new Request("https://snapcn.dev/api/webhooks/dodo", {
    method: "POST",
    headers: {
      "webhook-id": "msg_1",
      "webhook-timestamp": String(ts),
      "webhook-signature": `v1,${sig}`,
    },
    body: raw,
  });
}

const paid = (data: Record<string, unknown> = {}) => ({
  type: "payment.succeeded",
  data: {
    payment_id: "pay_1",
    checkout_session_id: "cks_1",
    metadata: { product: "lifetime", user_id: "user_1" },
    customer: { email: "buyer@example.com" },
    billing: { country: "IN" },
    card_issuing_country: "US",
    ...data,
  },
});

beforeEach(() => {
  h.grants.length = 0;
  h.row = null;
  process.env.DODO_WEBHOOK_SECRET = SECRET;
});

it("grants a regional price paid with a foreign card", async () => {
  const res = await POST(signed(paid()));
  expect(res.status).toBe(200);
  expect(h.grants.map((g) => g.status)).toEqual(["active"]);
});
