import "server-only";
import { asc, eq } from "drizzle-orm";
import { partnerPayouts, partners } from "@/lib/db/schema";
import {
  countryName,
  creditedTo,
  money,
  type PartnerSale,
  saleOf,
} from "@/lib/partners";
import { getDb } from "@/lib/server/db";
import {
  type DodoPayment,
  getPayment,
  listPaidPayments,
  snapcnBrand,
} from "@/lib/server/dodo";
import { partnerSaleEmail, sendEmail } from "@/lib/server/email";

export type Partner = typeof partners.$inferSelect;

/** No payment before this carries a source (`lib/source.ts`). */
const TRACKED_SINCE = "2026-12-23T00:00:00Z";

export async function listPartners(): Promise<Partner[]> {
  return getDb()
    .select()
    .from(partners)
    .orderBy(asc(partners.createdAt), asc(partners.slug));
}

export async function partnerByKey(key: string): Promise<Partner | null> {
  // Postgres throws on a malformed uuid; a mistyped link is a 404, not a 500.
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return null;
  const [row] = await getDb()
    .select()
    .from(partners)
    .where(eq(partners.key, key))
    .limit(1);
  return row ?? null;
}

/**
 * Dodo's paid payments, read at most once a minute. Every partner's page is
 * the same list filtered, so they share it.
 *
 * ponytail: rereads every payment since launch each time — a page per 100.
 * Remember the newest one seen when that is more than a few pages.
 */
const TTL_MS = 60_000;
let recent: { at: number; payments: Promise<DodoPayment[]> } | null = null;

function paidPayments(fresh: boolean): {
  at: number;
  payments: Promise<DodoPayment[]>;
} {
  if (!fresh && recent && Date.now() - recent.at < TTL_MS) return recent;
  const entry = { at: Date.now(), payments: listPaidPayments(TRACKED_SINCE) };
  recent = entry;
  // A failure is shown once and retried on the next load, not for a minute.
  entry.payments.catch(() => {
    if (recent === entry) recent = null;
  });
  return entry;
}

/**
 * One payment in full: the list has no settlement on it. Kept once settled,
 * under the two states that can still change it.
 */
const details = new Map<string, DodoPayment>();

async function detailOf(listed: DodoPayment): Promise<DodoPayment> {
  const key = [
    listed.payment_id,
    listed.refund_status,
    listed.dispute_status,
  ].join(":");
  const hit = details.get(key);
  if (hit) return hit;
  const full = await getPayment(listed.payment_id);
  if (!full) throw new Error(`Dodo lost payment ${listed.payment_id}`);
  // The list is where the dispute state is; the single payment spells it out
  // as an array instead.
  const payment = { ...full, dispute_status: listed.dispute_status };
  if (typeof payment.settlement_fee === "number") details.set(key, payment);
  return payment;
}

export type Sales = { readAt: Date; bySlug: Map<string, PartnerSale[]> };

/**
 * Every partner's sales, newest first, straight from Dodo. `only` limits the
 * per-payment reads to one partner; crediting still needs all the names, since
 * a sale is one partner's and not another's. Throws when Dodo does not answer.
 */
export async function partnerSales({
  only,
  fresh = false,
}: {
  only?: string;
  fresh?: boolean;
} = {}): Promise<Sales> {
  const read = paidPayments(fresh);
  const [all, payouts, payments] = await Promise.all([
    listPartners(),
    getDb().select().from(partnerPayouts),
    read.payments,
  ]);
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const slugs = new Set(bySlug.keys());
  const paid = new Map(payouts.map((p) => [p.paymentId, p]));

  const sales = new Map<string, PartnerSale[]>();
  await Promise.all(
    payments.map(async (listed) => {
      const slug = creditedTo(listed.metadata, slugs);
      const partner = slug ? bySlug.get(slug) : undefined;
      if (!partner || !earns(listed) || (only && slug !== only)) return;
      const sale = saleOf(
        await detailOf(listed),
        partner,
        paid.get(listed.payment_id),
      );
      sales.set(partner.slug, [...(sales.get(partner.slug) ?? []), sale]);
    }),
  );
  for (const list of sales.values())
    list.sort((a, b) => b.at.localeCompare(a.at));
  return { readAt: new Date(read.at), bySlug: sales };
}

/** First payments only: a renewal is ours, and a card change is of nothing. */
function earns(payment: DodoPayment): boolean {
  return payment.charge_type !== "renewal" && payment.total_amount !== 0;
}

/**
 * Records that these sales were paid out. The caller names the sales it saw;
 * what each is worth, and whether it is payable at all, is read again from
 * Dodo here. Returns what was recorded.
 */
export async function recordPayout(
  slug: string,
  paymentIds: string[],
  reference: string,
): Promise<PartnerSale[]> {
  const { bySlug } = await partnerSales({ only: slug, fresh: true });
  const due = (bySlug.get(slug) ?? []).filter(
    (s) => s.status === "payable" && paymentIds.includes(s.paymentId),
  );
  if (due.length === 0) return [];
  // The primary key is the guard: two clicks cannot pay one sale twice.
  const recorded = await getDb()
    .insert(partnerPayouts)
    .values(
      due.map((s) => ({
        paymentId: s.paymentId,
        partnerSlug: slug,
        amount: s.commission ?? 0,
        currency: s.currency,
        reference,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: partnerPayouts.paymentId });
  const ids = new Set(recorded.map((r) => r.id));
  return due.filter((s) => ids.has(s.paymentId));
}

/**
 * Mails the partner behind a payment, if there is one. Called by the webhook
 * with the payment it was sent, and never throws: the buyer's plan is already
 * granted, and a retry would only grant it again.
 */
export async function tellPartner(
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const payment = data as unknown as DodoPayment;
    const { source, last_source } = payment.metadata ?? {};
    if (!source && !last_source) return;
    if (!earns(payment)) return;

    const all = await listPartners();
    const slug = creditedTo(payment.metadata, new Set(all.map((p) => p.slug)));
    const partner = all.find((p) => p.slug === slug);
    if (!partner) return;
    // Every brand on the Dodo account posts to this webhook.
    if (payment.brand_id !== (await snapcnBrand())) return;

    const sale = saleOf(payment, partner, undefined);
    const own = sale.status === "own";
    await sendEmail(
      partnerSaleEmail(partner, {
        plan: sale.plan,
        country: countryName(sale.country),
        own,
        earns: own
          ? "Nothing, it is your own purchase"
          : sale.commission === null
            ? `${partner.percent}% of net, on your page once the payment settles`
            : money(sale.commission, sale.currency),
      }),
    );
  } catch (err) {
    console.warn("[partners] sale email not sent:", err);
  }
}
