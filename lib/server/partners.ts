import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Bank } from "@/lib/bank";
import { partnerPayouts, partners } from "@/lib/db/schema";
import {
  countryName,
  creditedTo,
  money,
  PARTNER,
  type PartnerSale,
  saleOf,
  totalsOf,
} from "@/lib/partners";
import { getDb } from "@/lib/server/db";
import {
  type DodoPayment,
  getPayment,
  listPaidPayments,
  snapcnBrand,
} from "@/lib/server/dodo";
import {
  partnerBankEmail,
  partnerPaidEmail,
  partnerSaleEmail,
  partnerWelcomeEmail,
  sendEmail,
} from "@/lib/server/email";

export type Partner = typeof partners.$inferSelect;

/** No payment before this carries a source (`lib/source.ts`). */
const TRACKED_SINCE = "2026-12-23T00:00:00Z";

export async function listPartners(): Promise<Partner[]> {
  return getDb()
    .select()
    .from(partners)
    .where(isNull(partners.removedAt))
    .orderBy(asc(partners.createdAt), asc(partners.slug));
}

export async function partnerByKey(key: string): Promise<Partner | null> {
  // Postgres throws on a malformed uuid; a mistyped link is a 404, not a 500.
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return null;
  const [row] = await getDb()
    .select()
    .from(partners)
    .where(and(eq(partners.key, key), isNull(partners.removedAt)))
    .limit(1);
  return row ?? null;
}

type Member = { id: string; email: string; name?: string | null };

/**
 * The partner behind a signed-in account, removed ones included. Somebody we
 * added by email becomes theirs the first time they sign in with it; every
 * sign-in we offer proves the address (`auth.ts`).
 */
export async function partnerOf(user: Member): Promise<Partner | null> {
  const db = getDb();
  const [mine] = await db
    .select()
    .from(partners)
    .where(eq(partners.userId, user.id))
    .limit(1);
  if (mine) return mine;
  const invited = db
    .select({ slug: partners.slug })
    .from(partners)
    .where(
      and(
        isNull(partners.userId),
        eq(sql`lower(${partners.email})`, user.email.toLowerCase()),
      ),
    )
    .orderBy(asc(partners.createdAt))
    .limit(1);
  const [claimed] = await db
    .update(partners)
    .set({ userId: user.id })
    .where(inArray(partners.slug, invited))
    .returning();
  return claimed ?? null;
}

/** Signs an account up under a link name. Null when the name is taken. */
export async function joinPartners(
  user: Member,
  { name, slug }: { name: string; slug: string },
): Promise<Partner | null> {
  const existing = await partnerOf(user);
  if (existing) return existing;
  // No conflict target: the name and the account are both unique, and a double
  // click trips the second.
  const [added] = await getDb()
    .insert(partners)
    .values({
      slug,
      name,
      email: user.email.toLowerCase(),
      userId: user.id,
      percent: PARTNER.percent,
    })
    .onConflictDoNothing()
    .returning();
  if (!added) return partnerOf(user);
  await sendEmail(partnerWelcomeEmail(added));
  return added;
}

/**
 * Saves where to send a partner's money. Mailed to them each time: if somebody
 * else is in their account, this is how they find out before the 10th.
 */
export async function saveBank(partner: Partner, bank: Bank): Promise<void> {
  await getDb()
    .update(partners)
    .set({ payTo: bank })
    .where(eq(partners.slug, partner.slug));
  await sendEmail(partnerBankEmail(partner, bank));
}

/** Their link stops earning and unpaid sales go. What was paid stays on record. */
export async function removePartner(slug: string): Promise<boolean> {
  const rows = await getDb()
    .update(partners)
    .set({ removedAt: new Date() })
    .where(and(eq(partners.slug, slug), isNull(partners.removedAt)))
    .returning({ slug: partners.slug });
  return rows.length > 0;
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
  const paid = due.filter((s) => ids.has(s.paymentId));
  const partner = (await listPartners()).find((p) => p.slug === slug);
  if (partner && paid.length > 0)
    await sendEmail(
      partnerPaidEmail(partner, {
        // `due` was read before the row existed, so its status is still old.
        amount: totalsOf(paid.map((s) => ({ ...s, status: "paid" }))).paid,
        sales: paid.length,
        reference,
      }),
    );
  return paid;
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
    if (!payment.metadata?.ref) return;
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
