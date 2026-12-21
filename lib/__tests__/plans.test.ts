import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  ANONYMOUS,
  BANNER_OFFER,
  bannerOfferFor,
  bannerOfferLive,
  CATALOGUE_PRICE,
  CHECKOUT_PRODUCTS,
  entitledPlan,
  isCheckoutProduct,
  oneTimePlanFor,
  PLANS,
  type PlanName,
  PPP_PRICES,
  planForProduct,
} from "@/lib/plans";

/**
 * `PRICES_RISEN` is read when lib/plans loads, so this suite pins the clock to
 * the early-bird window first — otherwise every assertion about $129 turns red
 * on 25 October. `vi.hoisted` runs before the imports below.
 */
vi.hoisted(() => {
  vi.useFakeTimers({ now: new Date("2026-09-17T12:00:00Z"), toFake: ["Date"] });
});

/**
 * The regression these exist for: `starter_annual` was in `CHECKOUT_PRODUCTS`'
 * ancestor map, in the pricing page and in `.env`, but `/api/checkout` compared
 * against two literals and the Dodo webhook granted on one — so the annual plan
 * 400'd at checkout, and would have taken $190 and granted nothing if it had
 * not. The compiler could not see it: a narrower union is still a valid index
 * into a wider map. Nothing here is about a single product; it is about the
 * three lists having been collapsed into one.
 */
describe("CHECKOUT_PRODUCTS", () => {
  const products = Object.keys(CHECKOUT_PRODUCTS) as Array<
    keyof typeof CHECKOUT_PRODUCTS
  >;

  it("accepts every product it defines", () => {
    expect(products.length).toBeGreaterThan(0);
    for (const p of products) expect(isCheckoutProduct(p)).toBe(true);
  });

  it("gives every product an env var name and a real plan or null", () => {
    for (const p of products) {
      const { env, plan } = CHECKOUT_PRODUCTS[p];
      expect(env, p).toMatch(/^DODO_PRODUCT_[A-Z_]+$/);
      if (plan !== null) expect(PLANS[plan as PlanName], p).toBeDefined();
    }
  });

  it("sells every catalogue product as pro, and the pack as no plan", () => {
    expect(CHECKOUT_PRODUCTS.everything_annual.plan).toBe("pro");
    expect(CHECKOUT_PRODUCTS.lifetime.plan).toBe("pro");
    expect(CHECKOUT_PRODUCTS.commercial.plan).toBe("pro");
    expect(CHECKOUT_PRODUCTS.pack.plan).toBeNull();
  });

  it("rejects inherited keys, plan names and junk", () => {
    // `in` would say true for these two — the guard uses Object.hasOwn.
    for (const junk of [
      "toString",
      "constructor",
      "pro",
      "",
      null,
      undefined,
      1,
    ])
      expect(isCheckoutProduct(junk), String(junk)).toBe(false);
  });

  it("documents every product's env var in .env.example", () => {
    const example = readFileSync(".env.example", "utf8");
    for (const p of products)
      expect(example, p).toContain(CHECKOUT_PRODUCTS[p].env);
  });

  it("values a product tag the same way for every caller", () => {
    // The webhook and /api/billing/sync both find their subject by
    // metadata.user_id alone, on an account that also sells Ruixen. Both ask
    // this, so both reject a foreign tag identically.
    expect(planForProduct("everything_annual")).toBe("pro");
    expect(planForProduct("pack")).toBeNull();
    for (const foreign of ["ruixen-pro", "toString", undefined, null, ""])
      expect(planForProduct(foreign), String(foreign)).toBeNull();
  });
});

/**
 * The regression: `/r/[file]` gated the paid registry on `if (!plan)`, so every
 * plan that was not free unlocked it — the $19 editor subscription installed
 * the components sold separately beside it, and the route could not tell the
 * difference because "paid" and "entitled to components" were the same
 * expression. They are not the same question, and this is the test that stops
 * the next paid tier from silently answering yes to both.
 */
describe("pro component entitlement", () => {
  it("keeps components out of every plan that does not sell them", () => {
    expect(PLANS.free.components).toBe(false);
    expect(PLANS.starter.components).toBe(false);
    expect(ANONYMOUS.components).toBe(false);
  });

  it("names the plans that unlock them, so a new tier has to opt in", () => {
    const unlocked = (Object.keys(PLANS) as PlanName[]).filter(
      (p) => PLANS[p].components,
    );
    expect(unlocked).toEqual(["pro"]);
  });

  it("sells the components through exactly three products, and names them", () => {
    // This used to read "sells no product that grants a components plan yet",
    // which was the right assertion while pro was unlaunched and is the wrong
    // one now that it is for sale. Kept as a named list rather than deleted:
    // the risk it was guarding has not gone away, it has changed shape. Before,
    // any product reaching a components plan was a leak; now, any product
    // *other than these three* reaching one is. A new cheap row that drifted to
    // `pro` would hand the whole catalogue to whoever bought it, and nobody
    // files a bug about getting more than they paid for.
    const selling = (
      Object.keys(CHECKOUT_PRODUCTS) as Array<keyof typeof CHECKOUT_PRODUCTS>
    ).filter((p) => {
      const { plan } = CHECKOUT_PRODUCTS[p];
      return plan !== null && PLANS[plan as PlanName].components;
    });
    expect(selling.sort()).toEqual([
      "commercial",
      "everything_annual",
      "lifetime",
    ]);
  });
});

/**
 * Shape D, the ladder decided 2026-09-12: the catalogue, the MCP and the
 * unmarked editor are one purchase, sold a year at a time, outright, or
 * outright for a company. The $19 Starter is retired.
 *
 * These are money bugs rather than typos. An annual row that answered
 * `oneTimePlanFor` would be re-granted on every renewal payment; a lifetime or
 * commercial row that did not would take the money and grant nothing, because
 * Dodo reports a one-time purchase only as a payment. And a retired `starter`
 * tag that still resolved would keep selling a tier the page no longer shows.
 */
describe("the catalogue ladder", () => {
  it("sells the catalogue as pro and retires starter", () => {
    expect(planForProduct("everything_annual")).toBe("pro");
    expect(planForProduct("lifetime")).toBe("pro");
    expect(planForProduct("commercial")).toBe("pro");
    expect(planForProduct("starter")).toBeNull();
    expect(planForProduct("starter_annual")).toBeNull();
    expect(planForProduct("founder")).toBeNull();
    expect(planForProduct("pack")).toBeNull();
  });

  it("gives components to the catalogue plans and to nothing else", () => {
    expect(PLANS.pro.components).toBe(true);
    expect(PLANS.starter.components).toBe(false);
    expect(PLANS.free.components).toBe(false);
  });

  it("grants outright only for one-time products that carry a plan", () => {
    expect(oneTimePlanFor("lifetime")).toBe("pro");
    expect(oneTimePlanFor("commercial")).toBe("pro");
    // The pack is one-time and entitles nothing.
    expect(oneTimePlanFor("pack")).toBeNull();
    // Subscriptions are granted by their own events, never by a payment.
    expect(oneTimePlanFor("everything_annual")).toBeNull();
    expect(oneTimePlanFor("anything-else")).toBeNull();
  });

  it("switches the list prices to the risen ones in a process started after the rise", async () => {
    vi.setSystemTime(new Date("2026-10-25T18:30:01Z"));
    vi.resetModules();
    const risen = await import("@/lib/plans");
    expect(risen.PRICES_RISEN).toBe(true);
    expect(risen.CATALOGUE_PRICE).toEqual({
      annual: "$179",
      lifetime: "$279",
      commercial: "$499",
    });
    expect(risen.CHECKOUT_PRODUCTS.everything_annual.cents).toBe(17900);
    vi.setSystemTime(new Date("2026-09-17T12:00:00Z"));
  });

  it("quotes the prices Dodo charges", () => {
    expect(CATALOGUE_PRICE).toEqual({
      annual: "$129",
      lifetime: "$249",
      commercial: "$499",
    });
  });

  it("prices annual and lifetime regionally, and never commercial", () => {
    for (const [country, row] of Object.entries(PPP_PRICES)) {
      expect(Object.keys(row).sort(), country).toEqual([
        "currency",
        "everything_annual",
        "lifetime",
      ]);
    }
  });

  it("names an env var for every product and never repeats one", () => {
    const envs = Object.values(CHECKOUT_PRODUCTS).map((p) => p.env);
    expect(new Set(envs).size).toBe(envs.length);
    for (const e of envs) expect(e).toMatch(/^DODO_PRODUCT_[A-Z_]+$/);
  });
});

describe("entitledPlan", () => {
  const now = Date.parse("2026-10-01T00:00:00Z");
  const later = new Date(now + 86_400_000);
  const earlier = new Date(now - 86_400_000);
  const row = (status: string, currentPeriodEnd: Date | null) => ({
    plan: "pro" as const,
    status,
    currentPeriodEnd,
  });

  it("keeps an active or outright plan", () => {
    expect(entitledPlan(row("active", later), now)).toBe("pro");
    expect(entitledPlan(row("active", null), now)).toBe("pro");
  });

  it("keeps a cancelled plan until its paid period ends, and not after", () => {
    expect(entitledPlan(row("cancelled", later), now)).toBe("pro");
    expect(entitledPlan(row("cancelled", earlier), now)).toBe("free");
  });

  it("drops a plan whose money did not arrive, or whose period has passed", () => {
    for (const status of [
      "failed",
      "on_hold",
      "paused",
      "expired",
      "refunded",
    ]) {
      expect(entitledPlan(row(status, later), now), status).toBe("free");
    }
    expect(entitledPlan(row("active", earlier), now)).toBe("free");
  });
});

describe("BANNER_OFFER (Christmas sale)", () => {
  it("prices Lifetime at $199 and Commercial at $399, the annual not at all", () => {
    const at = (product: string, cents: number) =>
      Math.round(cents * (1 - (bannerOfferFor(product)?.percent ?? 0) / 100));
    expect(at("lifetime", 27900)).toBe(19898);
    expect(at("commercial", 49900)).toBe(39900);
    expect(bannerOfferFor("everything_annual")).toBeNull();
    expect(bannerOfferFor("toString")).toBeNull();
  });

  it("is live only inside its window", () => {
    const start = Date.parse(BANNER_OFFER.startsAt);
    const end = Date.parse(BANNER_OFFER.endsAt);
    expect(bannerOfferLive(start - 1)).toBe(false);
    expect(bannerOfferLive(start)).toBe(true);
    expect(bannerOfferLive(end - 1)).toBe(true);
    expect(bannerOfferLive(end)).toBe(false);
  });
});
