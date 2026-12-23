import { describe, expect, it } from "vitest";
import type { DodoPayment } from "@/lib/server/dodo";
import {
  creditedTo,
  isPartnerSlug,
  money,
  type Payout,
  reachesMinimum,
  saleOf,
  totalsOf,
} from "../partners";

/** Somebody is paid from these numbers, and shown the sum behind them. */

const partner = { email: "Ana@acme.co", percent: 35 };
const NOW = Date.parse("2027-02-01T00:00:00Z");

/** Dodo's own figures for an annual plan bought in India (test mode). */
const payment = (extra: Partial<DodoPayment> = {}): DodoPayment => ({
  payment_id: "pay_1",
  status: "succeeded",
  created_at: "2026-12-24T00:00:00Z",
  customer: { email: "buyer@example.com" },
  metadata: { product: "everything_annual", ref: "acme" },
  total_amount: 554482,
  currency: "INR",
  settlement_amount: 5559,
  settlement_tax: 848,
  settlement_fee: 350,
  settlement_currency: "USD",
  billing: { country: "IN" },
  refunds: [],
  ...extra,
});
const sale = (extra?: Partial<DodoPayment>, payout?: Payout, now = NOW) =>
  saleOf(payment(extra), partner, payout, now);

describe("saleOf", () => {
  it("pays 35% of what is left after tax and Dodo's fee", () => {
    expect(sale()).toMatchObject({
      status: "payable",
      settled: { gross: 5559, tax: 848, fee: 350, net: 4361 },
      commission: 1526,
      currency: "USD",
      plan: "Pro",
    });
  });

  it("holds a sale for 30 days", () => {
    const at = (iso: string) => sale({}, undefined, Date.parse(iso)).status;
    expect(at("2027-01-22T23:59:59Z")).toBe("holding");
    expect(at("2027-01-23T00:00:00Z")).toBe("payable");
  });

  it("gives no number until Dodo has settled the payment", () => {
    expect(sale({ settlement_amount: null })).toMatchObject({
      status: "settling",
      commission: null,
    });
    // A missing fee is not a free one.
    expect(sale({ settlement_fee: null }).commission).toBeNull();
  });

  it("earns nothing on money that went back, or on their own purchase", () => {
    for (const [extra, status] of [
      [{ refund_status: "full" }, "reversed"],
      [{ dispute_status: "dispute_lost" }, "reversed"],
      [{ customer: { email: "ana@ACME.co " } }, "own"],
    ] as const) {
      expect(sale(extra)).toMatchObject({ status, commission: 0 });
    }
  });

  it("knows a partner's own purchase by account, whatever address it used", () => {
    const own = payment({ metadata: { product: "lifetime", user_id: "u1" } });
    expect(
      saleOf(own, { ...partner, userId: "u1" }, undefined, NOW),
    ).toMatchObject({ status: "own", commission: 0 });
    // Not joined to an account: two missing ids are not a match.
    expect(
      saleOf(payment(), { ...partner, userId: null }, undefined, NOW).status,
    ).toBe("payable");
  });

  it("waits out an open dispute and pays a won one", () => {
    expect(sale({ dispute_status: "dispute_opened" }).status).toBe("disputed");
    expect(sale({ dispute_status: "dispute_won" }).status).toBe("payable");
  });

  it("takes a partial refund off the net", () => {
    const half = sale({
      refund_status: "partial",
      refunds: [{ amount: 277241, status: "succeeded" }],
    });
    expect(half.settled?.net).toBe(2180);
    expect(half.commission).toBe(763);
  });

  it("keeps a paid sale at what was paid, whatever happens after", () => {
    const paid = sale(
      { refund_status: "full" },
      {
        amount: 1526,
        currency: "USD",
        reference: "PayPal 1",
        paidAt: new Date(NOW),
      },
    );
    expect(paid).toMatchObject({ status: "paid", commission: 1526 });
  });
});

it("credits one partner per sale: the last affiliate link clicked", () => {
  const slugs = new Set(["acme", "zed"]);
  const credited = (m?: Record<string, unknown>) => creditedTo(m, slugs);
  expect(credited({ ref: "zed,acme" })).toBe("zed");
  // A directory's own ?ref= after theirs, or a visit from Google, changes nothing.
  expect(credited({ ref: "uxdudu,acme", last_source: "google" })).toBe("acme");
  expect(credited({ ref: "uxdudu" })).toBeNull();
  // Anyone can join as "acme"; a campaign tagged that is still not theirs.
  expect(credited({ source: "acme", last_source: "acme" })).toBeNull();
  expect(credited(undefined)).toBeNull();
});

it("never adds two currencies together", () => {
  const eur = { settlement_currency: "EUR" };
  expect(totalsOf([sale(), sale(eur), sale(eur)])).toEqual({
    holding: "$0.00",
    payable: "$15.26 + €30.52",
    paid: "$0.00",
  });
  expect(money(5000, "JPY")).toBe("¥5,000");
});

it("refuses a link name that already means something", () => {
  for (const name of ["acme", "jane-doe", "a1"])
    expect(isPartnerSlug(name), name).toBe(true);
  for (const name of [
    "x",
    "github",
    "google",
    "tw",
    "cli",
    "nudge",
    "banner",
    "skill-demo",
    "a.co",
    "A",
    "",
  ])
    expect(isPartnerSlug(name), name).toBe(false);
});

it("sends nothing under the minimum, and counts only what is ready", () => {
  const sale = (commission: number, status = "payable") =>
    ({ commission, status, currency: "USD" }) as Parameters<
      typeof reachesMinimum
    >[0][number];
  expect(reachesMinimum([sale(6637)])).toBe(false);
  expect(reachesMinimum([sale(6637), sale(9999, "holding")])).toBe(false);
  // Last month's carried-over sale and this month's together.
  expect(reachesMinimum([sale(6637), sale(3363)])).toBe(true);
});
