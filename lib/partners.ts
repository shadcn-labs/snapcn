import { TIER_NAME, tierForProduct } from "@/lib/plans";
import type { DodoPayment } from "@/lib/server/dodo";
import { isTakenSource, REF_NAME } from "@/lib/source";

/**
 * The partner deal: a share of net revenue on the first payment of every sale
 * a partner's link brings.
 *
 * Pure arithmetic over a Dodo payment, so the partner's page, the sale email
 * and the payout all say the same number.
 */
export const PARTNER = {
  /** For new partners. An existing one keeps the percent on their row. */
  percent: 35,
  /** `lib/source.ts`'s cookie lifetime. */
  cookieDays: 90,
  /** Before a sale is payable: a card dispute can land weeks later. */
  holdDays: 30,
  /** Day of the month we send what is ready; Dodo has paid us by then. */
  payDay: 10,
  /** Dollars ready before we send any: a wire abroad costs too much for less. */
  minPayout: 100,
} as const;

const DAY_MS = 86_400_000;

/** A link name: what goes after `?ref=`. */
export function isPartnerSlug(slug: string): boolean {
  return REF_NAME.test(slug) && !isTakenSource(slug);
}

/**
 * The one partner a payment belongs to: whoever's link was clicked last. One,
 * so two partners on the same buyer are never both paid.
 */
export function creditedTo(
  metadata: Record<string, unknown> | undefined,
  slugs: ReadonlySet<string>,
): string | null {
  const refs = metadata?.ref;
  if (typeof refs !== "string") return null;
  return refs.split(",").find((ref) => slugs.has(ref)) ?? null;
}

export type SaleStatus =
  /** Dodo has not settled it, so the net is not known yet. */
  | "settling"
  | "holding"
  | "payable"
  | "paid"
  /** An open card dispute. */
  | "disputed"
  /** Refunded, or a dispute lost: the money left. */
  | "reversed"
  /** Bought by the partner, by address or by account. */
  | "own";

export type PartnerSale = {
  paymentId: string;
  at: string;
  plan: string;
  country: string | null;
  status: SaleStatus;
  /** What the buyer saw on their card. */
  charged: { amount: number; currency: string } | null;
  /** All in minor units of `currency`. Null until Dodo settles the payment. */
  settled: {
    currency: string;
    gross: number;
    tax: number;
    fee: number;
    refunded: number;
    net: number;
  } | null;
  /** Their share, in `currency`. Zero when it earns nothing. */
  commission: number | null;
  currency: string;
  payableOn: string;
  payout: { reference: string; paidAt: string } | null;
};

export type Payout = {
  amount: number;
  currency: string;
  reference: string;
  paidAt: Date;
};

export function saleOf(
  payment: DodoPayment,
  partner: { email: string; percent: number; userId?: string | null },
  payout: Payout | undefined,
  now: number = Date.now(),
): PartnerSale {
  const settled = settlementOf(payment);
  const payableAt = Date.parse(payment.created_at) + PARTNER.holdDays * DAY_MS;
  const tier = tierForProduct(payment.metadata?.product);
  const status = statusOf(payment, partner, {
    paid: Boolean(payout),
    settled: Boolean(settled),
    held: payableAt > now,
  });
  const earned = settled
    ? Math.max(0, Math.round((settled.net * partner.percent) / 100))
    : null;

  return {
    paymentId: payment.payment_id,
    at: payment.created_at,
    plan: tier ? TIER_NAME[tier] : "Template pack",
    country: payment.billing?.country ?? null,
    status,
    charged:
      typeof payment.total_amount === "number" && payment.currency
        ? { amount: payment.total_amount, currency: payment.currency }
        : null,
    settled,
    commission:
      payout?.amount ??
      (status === "own" || status === "reversed" ? 0 : earned),
    currency: payout?.currency ?? settled?.currency ?? "USD",
    payableOn: new Date(payableAt).toISOString(),
    payout: payout
      ? { reference: payout.reference, paidAt: payout.paidAt.toISOString() }
      : null,
  };
}

function statusOf(
  payment: DodoPayment,
  partner: { email: string; userId?: string | null },
  { paid, settled, held }: { paid: boolean; settled: boolean; held: boolean },
): SaleStatus {
  if (paid) return "paid";
  const buyer = payment.customer?.email?.trim().toLowerCase();
  if (buyer && buyer === partner.email.toLowerCase()) return "own";
  if (partner.userId && payment.metadata?.user_id === partner.userId)
    return "own";
  if (payment.refund_status === "full") return "reversed";
  const dispute = payment.dispute_status;
  if (dispute && !/won|cancelled/.test(dispute)) {
    return /lost|accepted|expired/.test(dispute) ? "reversed" : "disputed";
  }
  if (!settled) return "settling";
  return held ? "holding" : "payable";
}

/**
 * What the sale left us: the settled charge, less the tax and the processing
 * fee Dodo took out of it, less any part of it given back.
 */
function settlementOf(payment: DodoPayment): PartnerSale["settled"] {
  const gross = payment.settlement_amount;
  const fee = payment.settlement_fee;
  // A missing fee is "not known yet", never "no fee": the page would show a
  // commission that shrinks later.
  if (typeof gross !== "number" || typeof fee !== "number") return null;
  const tax = payment.settlement_tax ?? 0;
  const returned = (payment.refunds ?? [])
    .filter((r) => r.status === "succeeded")
    .reduce((sum, r) => sum + (r.amount ?? 0), 0);
  // Refunds are in the buyer's currency; the share returned is not.
  const share =
    returned && payment.total_amount
      ? Math.min(1, returned / payment.total_amount)
      : 0;
  const kept = gross - tax - fee;
  const refunded = Math.round(kept * share);
  return {
    currency: payment.settlement_currency ?? "USD",
    gross,
    tax,
    fee,
    refunded,
    net: kept - refunded,
  };
}

export type Totals = Record<"holding" | "payable" | "paid", string>;

/** Commission by state. Currencies are listed apart, never added together. */
export function totalsOf(sales: PartnerSale[]): Totals {
  const sum = (statuses: SaleStatus[]) => {
    const by = new Map<string, number>();
    for (const s of sales) {
      if (statuses.includes(s.status) && s.commission)
        by.set(s.currency, (by.get(s.currency) ?? 0) + s.commission);
    }
    return by.size
      ? [...by].map(([currency, n]) => money(n, currency)).join(" + ")
      : money(0, "USD");
  };
  return {
    holding: sum(["holding", "disputed"]),
    payable: sum(["payable"]),
    paid: sum(["paid"]),
  };
}

/**
 * Whether what is ready is enough to send. Below it nothing is lost: the sales
 * stay ready and count towards next month.
 * ponytail: a euro counts as a dollar here; convert if we settle in anything
 * further from one.
 */
export function reachesMinimum(sales: PartnerSale[]): boolean {
  const ready = sales
    .filter((s) => s.status === "payable")
    .reduce((sum, s) => sum + (s.commission ?? 0), 0);
  return ready >= PARTNER.minPayout * 100;
}

export function money(minor: number, currency: string): string {
  const format = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(minor / 10 ** digits);
}

/**
 * What a sale at this list price pays, about: 35% after Dodo's 4% + 40¢ and
 * the 1.5% a card from another country adds. Tax sits on top of our price and
 * never enters. Only ever shown with a "~"; a real sale uses the real fee.
 */
export function estimate(priceCents: number): { net: number; earns: number } {
  const net = priceCents - Math.round(priceCents * 0.055) - 40;
  return { net, earns: Math.round((net * PARTNER.percent) / 100) };
}

/** Dollars from cents, with cents shown only when there are some: $279, $83.70. */
export function usd(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function countryName(code: string | null): string {
  if (!code) return "Unknown";
  try {
    return new Intl.DisplayNames("en", { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
