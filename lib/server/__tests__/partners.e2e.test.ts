/**
 * Partner sales and payouts against a real Postgres, with Dodo faked at the
 * network. Skipped unless `E2E_DATABASE_URL` points at a THROWAWAY database —
 * it empties the partner tables. Setup: `team-licence.e2e.test.ts`.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  if (process.env.E2E_DATABASE_URL)
    process.env.DATABASE_URL = process.env.E2E_DATABASE_URL;
  process.env.DODO_API_KEY = "test";
  process.env.DODO_PRODUCT_LIFETIME = "pdt_life";
  return { down: false, mails: [] as Record<string, string>[], email: "" };
});

vi.mock("@/auth", () => ({ auth: async () => ({ user: { email: h.email } }) }));
vi.mock("@/lib/server/email", async (original) => ({
  ...(await original<typeof import("@/lib/server/email")>()),
  sendEmail: async (mail: Record<string, string>) => h.mails.push(mail),
}));

import { sql } from "drizzle-orm";
import { partners } from "@/lib/db/schema";
import { isAdmin } from "@/lib/server/admin";
import { getDb } from "@/lib/server/db";
import {
  partnerByKey,
  partnerSales,
  recordPayout,
  tellPartner,
} from "@/lib/server/partners";

const payment = (id: string, source: string, extra = {}) => ({
  payment_id: id,
  status: "succeeded",
  created_at: "2020-01-01T00:00:00Z",
  charge_type: null,
  brand_id: "brnd_snapcn",
  customer: { email: "buyer@example.com" },
  metadata: { product: "lifetime", source },
  total_amount: 19900,
  currency: "USD",
  settlement_amount: 19900,
  settlement_tax: 0,
  settlement_fee: 936,
  settlement_currency: "USD",
  billing: { country: "DE" },
  ...extra,
});
const PAYMENTS = [
  payment("pay_a", "acme"),
  payment("pay_b", "acme"),
  payment("pay_new", "acme", { created_at: new Date().toISOString() }),
  payment("pay_renewal", "acme", { charge_type: "renewal" }),
  payment("pay_zed", "zed"),
  payment("pay_nobody", "google"),
];

vi.stubGlobal("fetch", async (input: string) => {
  if (h.down) return new Response("", { status: 502 });
  const url = new URL(input);
  if (url.pathname.startsWith("/products/"))
    return Response.json({ brand_id: "brnd_snapcn" });
  if (url.pathname === "/payments") {
    expect(url.searchParams.get("brand_id")).toBe("brnd_snapcn");
    // As Dodo does: no settlement on a list.
    return Response.json({
      items: PAYMENTS.map(({ settlement_amount, settlement_fee, ...p }) => p),
    });
  }
  return Response.json(
    PAYMENTS.find((p) => url.pathname.endsWith(p.payment_id)),
  );
});

describe.skipIf(!process.env.E2E_DATABASE_URL)("partners", () => {
  let key = "";

  beforeAll(async () => {
    await getDb().execute(sql`truncate partner, partner_payout`);
    const rows = await getDb()
      .insert(partners)
      .values([
        { slug: "acme", name: "Acme", email: "a@acme.co", percent: 35 },
        { slug: "zed", name: "Zed", email: "z@zed.co", percent: 20 },
      ])
      .returning();
    key = rows[0].key;
  });

  it("opens only on the exact private key", async () => {
    expect((await partnerByKey(key))?.slug).toBe("acme");
    expect(await partnerByKey(crypto.randomUUID())).toBeNull();
    expect(await partnerByKey("acme")).toBeNull();
  });

  it("shows a partner their sales and nobody else's", async () => {
    const { bySlug } = await partnerSales({ only: "acme" });
    expect([...bySlug.keys()]).toEqual(["acme"]);
    expect(
      bySlug
        .get("acme")
        ?.map((s) => s.paymentId)
        .sort(),
    ).toEqual(["pay_a", "pay_b", "pay_new"]);
  });

  it("pays each sale once, only when ready, only to its own partner", async () => {
    const all = PAYMENTS.map((p) => p.payment_id);
    const [one, two] = await Promise.all([
      recordPayout("acme", all, "PayPal 1"),
      recordPayout("acme", all, "PayPal 1"),
    ]);
    expect([...one, ...two].map((s) => s.paymentId).sort()).toEqual([
      "pay_a",
      "pay_b",
    ]);
    expect(await recordPayout("acme", all, "PayPal 2")).toEqual([]);
    const { bySlug } = await partnerSales();
    const acme = bySlug.get("acme") ?? [];
    expect(acme.map((s) => s.status).sort()).toEqual([
      "holding",
      "paid",
      "paid",
    ]);
    expect(acme.find((s) => s.status === "paid")?.commission).toBe(6637);
    expect(bySlug.get("zed")?.[0].status).toBe("payable");
  });

  it("throws when Dodo is down, so no page says 'no sales'", async () => {
    h.down = true;
    await expect(partnerSales({ fresh: true })).rejects.toThrow();
    h.down = false;
    expect((await partnerSales()).bySlug.size).toBe(2);
  });

  it("mails the partner, and not for another brand or a stranger", async () => {
    await tellPartner(PAYMENTS[0]);
    expect(h.mails).toHaveLength(1);
    expect(h.mails[0].to).toBe("a@acme.co");
    expect(h.mails[0].text).toContain("You earn: $66.37");
    expect(h.mails[0].text).toContain(key);
    expect(h.mails[0].text).not.toContain("buyer@example.com");
    await tellPartner({ ...PAYMENTS[0], brand_id: "brnd_other" });
    await tellPartner(PAYMENTS[5]);
    expect(h.mails).toHaveLength(1);
  });

  it("lets in only the addresses in ADMIN_EMAILS", async () => {
    h.email = "me@snapcn.dev";
    delete process.env.ADMIN_EMAILS;
    expect(await isAdmin()).toBe(false);
    process.env.ADMIN_EMAILS = "other@x.co, Me@snapcn.dev";
    expect(await isAdmin()).toBe(true);
    h.email = "";
    expect(await isAdmin()).toBe(false);
  });
});
