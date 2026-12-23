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
import type { Bank } from "@/lib/bank";
import { partners, users } from "@/lib/db/schema";
import { isAdmin } from "@/lib/server/admin";
import { getDb } from "@/lib/server/db";
import {
  joinPartners,
  listPartners,
  partnerByKey,
  partnerOf,
  partnerSales,
  recordPayout,
  removePartner,
  saveBank,
  tellPartner,
} from "@/lib/server/partners";

const payment = (id: string, ref: string, extra = {}) => ({
  payment_id: id,
  status: "succeeded",
  created_at: "2020-01-01T00:00:00Z",
  charge_type: null,
  brand_id: "brnd_snapcn",
  customer: { email: "buyer@example.com" },
  metadata: { product: "lifetime", ref },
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
  payment("pay_nobody", "uxdudu"),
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
    await getDb()
      .insert(users)
      .values(
        ["ana", "bo", "zed"].map((id) => ({
          id: `e2e-${id}`,
          email: `e2e-${id}@x.co`,
        })),
      )
      .onConflictDoNothing();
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
    h.mails.length = 0;
    const [one, two] = await Promise.all([
      recordPayout("acme", all, "PayPal 1"),
      recordPayout("acme", all, "PayPal 1"),
    ]);
    expect([...one, ...two].map((s) => s.paymentId).sort()).toEqual([
      "pay_a",
      "pay_b",
    ]);
    expect(await recordPayout("acme", all, "PayPal 2")).toEqual([]);
    expect(h.mails.map((m) => m.subject).join()).toContain("We sent you $");
    expect(h.mails[0].text).toContain("Reference: PayPal 1");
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
    h.mails.length = 0;
    await tellPartner(PAYMENTS[0]);
    expect(h.mails).toHaveLength(1);
    expect(h.mails[0].to).toBe("a@acme.co");
    expect(h.mails[0].text).toContain("You earn: $66.37");
    expect(h.mails[0].text).toContain("/partners");
    expect(h.mails[0].text).not.toContain("buyer@example.com");
    await tellPartner({ ...PAYMENTS[0], brand_id: "brnd_other" });
    await tellPartner(PAYMENTS[5]);
    expect(h.mails).toHaveLength(1);
  });

  const ana = { id: "e2e-ana", email: "E2E-Ana@x.co", name: "Ana" };
  const bo = { id: "e2e-bo", email: "e2e-bo@x.co", name: "Bo" };

  it("signs somebody up once, however often they click", async () => {
    h.mails.length = 0;
    expect(await partnerOf(ana)).toBeNull();
    const [one, two] = await Promise.all([
      joinPartners(ana, { name: "Ana", slug: "ana" }),
      joinPartners(ana, { name: "Ana", slug: "ana2" }),
    ]);
    expect(one?.slug).toBe(two?.slug);
    expect(one).toMatchObject({
      userId: "e2e-ana",
      email: "e2e-ana@x.co",
      percent: 35,
    });
    expect(h.mails).toHaveLength(1);
    expect(h.mails[0].text).toContain(`/?ref=${one?.slug}`);
    expect((await partnerOf(ana))?.slug).toBe(one?.slug);
  });

  it("does not hand out a name somebody has", async () => {
    expect(await joinPartners(bo, { name: "Bo", slug: "acme" })).toBeNull();
    expect(await partnerOf(bo)).toBeNull();
  });

  it("gives an invited partner their page on first sign-in, and nobody else's", async () => {
    const zed = { id: "e2e-zed", email: "z@zed.co" };
    expect(await partnerOf({ ...bo, email: "not-z@zed.co" })).toBeNull();
    expect((await partnerOf(zed))?.slug).toBe("zed");
    // Taken: the same address on another account finds nothing.
    expect(await partnerOf({ ...bo, email: "z@zed.co" })).toBeNull();
  });

  it("saves bank details, and mails only the last digits", async () => {
    h.mails.length = 0;
    const partner = await partnerOf(ana);
    if (!partner) throw new Error("no partner");
    const bank: Bank = {
      country: "DE",
      type: "personal",
      values: {
        holder: "Ana",
        account: "DE89370400440532013000",
        swift: "COBADEFF",
        bankName: "Commerzbank",
      },
      updatedAt: "2026-12-23T00:00:00Z",
    };
    await saveBank(partner, bank);
    expect((await partnerOf(ana))?.payTo).toEqual(bank);
    expect(JSON.stringify(h.mails[0])).toContain("3000");
    expect(JSON.stringify(h.mails[0])).not.toContain("37040044");
  });

  it("removes a partner for good: no credit, no list, the name stays taken", async () => {
    expect(await removePartner("zed")).toBe(true);
    expect(await removePartner("zed")).toBe(false);
    expect((await listPartners()).map((p) => p.slug)).not.toContain("zed");
    expect((await partnerSales()).bySlug.has("zed")).toBe(false);
    expect(await joinPartners(bo, { name: "Bo", slug: "zed" })).toBeNull();
    const still = await partnerOf({ id: "e2e-zed", email: "z@zed.co" });
    expect(still?.removedAt).toBeInstanceOf(Date);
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
