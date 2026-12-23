import { NextResponse } from "next/server";
import { captureServer } from "@/lib/analytics-server";
import {
  licenceForProduct,
  oneTimePlanFor,
  planForProduct,
  TIER_NAME,
  tierForProduct,
} from "@/lib/plans";
import { isDbConfigured } from "@/lib/server/db";
import {
  type DodoEvent,
  getPayment,
  verifyWebhookSignature,
} from "@/lib/server/dodo";
import {
  paymentFailedEmail,
  proReadyEmail,
  sendEmail,
} from "@/lib/server/email";
import {
  activatePlan,
  billingFor,
  userIdForEmail,
} from "@/lib/server/entitlements";
import { tellPartner } from "@/lib/server/partners";
import { attributionOf } from "@/lib/source";

// Node runtime: the signature check is an HMAC through `node:crypto` and a
// `timingSafeEqual`, neither of which exists on the Edge runtime.
export const runtime = "nodejs";

/**
 * POST /api/webhooks/dodo — the only thing in this app that grants a paid plan.
 *
 * `/api/checkout` hands out a link and learns nothing; a subscription created
 * there is `pending` until the money moves. Everything a user is entitled to is
 * decided by an event that arrives here, which makes this file the trust
 * boundary for the whole paid tier: a request that gets past the signature
 * check can give itself Starter for free.
 *
 * Two rules follow from that, and both are easy to break by accident:
 *
 *  1. Verify the *raw* bytes, before parsing (see below).
 *  2. Never skip verification because the secret is missing.
 *
 * Everything else is about retries. Dodo re-sends any event that does not get a
 * 2xx, with backoff, for days — so the status code here is not decoration, it
 * is the decision "should this be tried again?". Answer it wrong in the
 * generous direction and one unprocessable event is redelivered forever;
 * answer it wrong in the other direction and a paid subscription silently
 * never activates.
 */

export async function POST(request: Request) {
  const secret = process.env.DODO_WEBHOOK_SECRET;
  if (!secret) {
    // The tempting branch here is "no secret configured, so accept the event" —
    // it makes local testing pleasant and it is a hole with a two-year fuse. It
    // works perfectly in dev, and the first time the variable is missing from a
    // production deploy the endpoint starts handing out plans to whoever posts
    // a plausible JSON body. Failing loudly costs a retry; a delayed
    // activation is recoverable and a forged one is not.
    return NextResponse.json(
      { error: "Billing webhooks aren't configured yet." },
      { status: 503 },
    );
  }

  // The signature covers these exact bytes, so they are what gets verified.
  // `await request.json()` first and then re-stringifying looks equivalent and
  // is not: JSON.stringify reorders nothing but drops the sender's whitespace,
  // re-escapes unicode, and renders numbers its own way — all invisible in the
  // parsed object, all fatal to an HMAC. Read the text once, verify it, parse
  // it after. There is no second chance to read the body.
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers, secret)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  // `Partial`, because the type describes what Dodo sends and this is a body
  // that has only been proven *signed* — the fields are still read one at a
  // time below rather than trusted wholesale.
  let event: Partial<DodoEvent>;
  try {
    event = (JSON.parse(raw) ?? {}) as Partial<DodoEvent>;
  } catch {
    // Signed but unparseable means the sender is broken in a way retrying
    // cannot fix, and 400 stops the redelivery loop.
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const type = typeof event.type === "string" ? event.type : "";
  const data = event.data ?? {};
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  // A guest checkout carries no user id — only the email typed on Dodo's page,
  // which is the account (`userIdForEmail`). Only for our own products: this
  // endpoint also hears the other brand on the Dodo account, and its events
  // must never create a snapcn user.
  const guestEmail = str(
    (data.customer as { email?: unknown } | undefined)?.email,
  );
  const ours = Boolean(
    planForProduct(metadata.product) || oneTimePlanFor(metadata.product),
  );

  // A failed checkout grants nothing, so it is handled before any account is
  // looked up — a guest who never paid has no account to find. Only checkout
  // attempts (they carry a session and a link back into it): a failed renewal
  // is Dodo's to retry, and "try again" there would sell a second subscription.
  if (type === "payment.failed") {
    const retry = str(data.payment_link);
    if (
      ours &&
      guestEmail &&
      str(data.checkout_session_id) &&
      retry?.startsWith("https://")
    ) {
      await sendEmail(
        paymentFailedEmail(guestEmail, str(data.error_code), retry),
      );
    }
    return NextResponse.json({ ok: true });
  }

  // Reported, never acted on. Also before the account lookup: the event is
  // about a payment and carries none of that payment's metadata.
  if (type === "refund.succeeded" || type === "dispute.lost") {
    await reportRefund(type, data);
    return NextResponse.json({ ok: true });
  }

  if (!str(metadata.user_id) && !(ours && guestEmail)) {
    // 200, deliberately, on an event this app cannot use. A 4xx would put it
    // back in Dodo's retry queue and it would return for days — but no number
    // of redeliveries will ever add a `user_id` that was never set. Events
    // reach this branch legitimately: a subscription created by hand in the
    // Dodo dashboard, or another integration sharing the same business
    // account. Acknowledge, log, move on.
    console.warn(`[dodo] ${type || "event"} with no metadata.user_id, ignored`);
    return NextResponse.json({ ok: true });
  }

  if (!isDbConfigured) {
    // Nowhere to write the entitlement. 503 keeps the event in Dodo's retry
    // queue rather than acknowledging a payment that left no trace — this is
    // the one unconfigured case where dropping the request is worse than
    // failing it.
    return NextResponse.json(
      { error: "Billing isn't configured yet." },
      { status: 503 },
    );
  }

  // Activation creates a guest's account; any other event only finds one, so a
  // failed first payment does not leave an empty account behind.
  let resolved = str(metadata.user_id);
  if (!resolved && guestEmail) {
    const activates =
      type === "subscription.active" ||
      type === "subscription.renewed" ||
      type === "payment.succeeded";
    try {
      resolved = await userIdForEmail(guestEmail, { create: activates });
    } catch (err) {
      console.error(`[dodo] ${type} could not resolve the buyer:`, err);
      return NextResponse.json({ error: "Retry." }, { status: 500 });
    }
  }
  if (!resolved) {
    console.warn(`[dodo] ${type} for a guest with no account, ignored`);
    return NextResponse.json({ ok: true });
  }
  const userId = resolved;
  // A guest has no session to land in, so the address they paid with is told
  // where the plan is. `sendEmail` never throws.
  const tellGuest = async () => {
    if (!str(metadata.user_id) && guestEmail) {
      const tier = tierForProduct(metadata.product);
      await sendEmail(
        proReadyEmail(guestEmail, tier ? TIER_NAME[tier] : "Pro"),
      );
    }
  };

  /**
   * The sale, reported once, from `payment.succeeded`.
   *
   * Not at the top of the handler: this endpoint also hears cancellations,
   * failures and another brand's events, and every one of them is a signed,
   * parseable payload. And not from `subscription.active`, where annual sales
   * were reported until Dec 2026: a subscription payload has no amount, so
   * every one of them landed with none. The payment behind it has the amount
   * and the same metadata. `captureServer` never throws and is awaited so the lambda is
   * not killed before the request leaves.
   */
  const reportSale = async (
    kind: "subscription" | "lifetime" | "pack",
    plan: string,
    renewal = false,
  ) => {
    // Before the analytics opt-out below: that hides a sale from our charts,
    // and must not hide one from the partner who is owed for it.
    if (!renewal) await tellPartner(data);
    // `?notrack=1` on the browser that checked out: one of our own tests.
    if (metadata.notrack) return;
    const attribution = attributionOf(metadata);
    const billing = data.billing as { country?: unknown } | undefined;
    // The signed-in id, else the browser that checked out, else the account
    // the webhook made for a guest. Never the email.
    const buyer = str(metadata.user_id) ?? str(metadata.visitor) ?? userId;
    await captureServer("purchase_completed", buyer, {
      ...attribution,
      country: attribution.country ?? str(billing?.country),
      payment_id: str(data.payment_id),
      ...revenueOf(data),
      $process_person_profile: true,
      $set: { customer: true, plan },
      $set_once: {
        first_source: attribution.source,
        first_campaign: attribution.campaign,
        first_referrer: attribution.referrer,
        bought_from: attribution.last_source ?? attribution.source,
      },
      // On the event as well: a breakdown by it needs no person lookup.
      bought_from: attribution.last_source ?? attribution.source ?? null,
      kind,
      plan,
      renewal,
      product: str(metadata.product) ?? null,
      // Dodo reports minor units. Both names appear across its payloads, so
      // read either rather than guess which product sent this one.
      amount: num(data.total_amount) ?? num(data.amount) ?? null,
      currency: str(data.currency) ?? null,
    });
  };

  /**
   * Whether a subscription event may touch this account's row at all.
   *
   * There is one billing row per account, so an event writes over whatever is
   * there. Two sequences took a paying customer's access away (reproduced on a
   * local database, 2026-09-30):
   *
   *   - annual, then Lifetime, then the annual cancelled or expired: the old
   *     subscription's lapse event overwrote the Lifetime grant, and the
   *     buyer lost Pro — at once on `expired`, at the old period end on
   *     `cancelled`.
   *   - an event for a subscription the row no longer holds landing late.
   *
   * So a subscription event is ignored when the row is an outright grant
   * (Lifetime or Commercial: active, no subscription, no period end — nothing
   * a subscription could add to), and a lapse is ignored when it names a
   * different subscription from the one on the row.
   */
  const subscriptionMayWrite = async (lapse: boolean): Promise<boolean> => {
    const row = await billingFor(userId);
    if (!row) return true;
    const outright =
      row.status === "active" &&
      row.plan !== "free" &&
      row.subscriptionId === null &&
      row.currentPeriodEnd === null;
    if (outright) return false;
    const eventSub = str(data.subscription_id);
    // A row refunded by the old regional-card guard (removed 2026-12-05): its
    // subscription may never write again, or a late event would re-grant it.
    if (row.status === "refunded" && row.subscriptionId === eventSub)
      return false;
    if (
      lapse &&
      row.subscriptionId &&
      eventSub &&
      row.subscriptionId !== eventSub
    ) {
      return false;
    }
    return true;
  };

  try {
    switch (type) {
      // There is no `subscription.created` in Dodo's vocabulary, and there
      // should not be one here either: `active` is the first event that means
      // the money arrived.
      case "subscription.active":
      case "subscription.renewed": {
        // The comment above says other integrations on the same Dodo business
        // account legitimately reach this endpoint — and this business account
        // also sells Ruixen. A signed `subscription.active` from a *different*
        // product whose metadata happens to carry a `user_id` must not hand out
        // snapcn Starter, so the grant is keyed on the product tag that
        // `/api/checkout` writes, not on the event type alone.
        const plan = planForProduct(metadata.product);
        if (!plan) {
          console.warn(
            `[dodo] ${type} for product ${str(metadata.product) || "(untagged)"}, not ours — ignored`,
          );
          break;
        }
        if (!(await subscriptionMayWrite(false))) {
          console.info(
            `[dodo] ${type} for ${userId} ignored: holds an outright grant`,
          );
          break;
        }
        await activatePlan({
          userId,
          plan,
          subscriptionId: str(data.subscription_id),
          customerId: str(
            (data.customer as { customer_id?: unknown } | undefined)
              ?.customer_id,
          ),
          status: "active",
          licence: licenceForProduct(metadata.product),
          // Dodo has no `current_period_end` — `next_billing_date` is the
          // renewal instant, and `expires_at` (null on an open-ended sub) is
          // the end of the whole term, which is a different question.
          currentPeriodEnd: date(data.next_billing_date),
        });
        if (type === "subscription.active") await tellGuest();
        break;
      }

      case "subscription.cancelled":
      case "subscription.expired":
      case "subscription.failed":
      case "subscription.on_hold":
      case "subscription.paused": {
        // The same product guard as the activation above, for the same reason:
        // this business account also sells Ruixen, and a foreign subscription
        // being cancelled must not write a `cancelled` row over somebody's live
        // snapcn plan. The grant was guarded and the revoke was not.
        const plan = planForProduct(metadata.product);
        if (!plan) {
          console.warn(
            `[dodo] ${type} for product ${str(metadata.product) || "(untagged)"}, not ours — ignored`,
          );
          break;
        }
        if (!(await subscriptionMayWrite(true))) {
          console.info(
            `[dodo] ${type} for ${userId} ignored: not the subscription on the row`,
          );
          break;
        }
        // The plan itself does not change here and only the status moves.
        // `planFor` is the single place that decides what a non-active status
        // is worth, so honouring a cancelled subscription until its paid month
        // runs out is a rule this handler never needs to know. Writing `free`
        // here instead would revoke a paid month the instant someone clicks
        // cancel, which is both wrong and the kind of wrong that arrives as a
        // chargeback.
        await activatePlan({
          userId,
          plan,
          subscriptionId: str(data.subscription_id),
          // Dodo's own word for the state, with the event type as the fallback
          // for a payload that omits it. Recorded verbatim: the column is text
          // precisely so a status we have never seen cannot break the write.
          status: str(data.status) ?? type.slice("subscription.".length),
          currentPeriodEnd: date(data.next_billing_date),
        });
        break;
      }

      case "payment.succeeded": {
        // A lifetime seat arrives here and nowhere else: Dodo reports a
        // one-time purchase as a payment and never as a subscription, so this
        // is the only branch that can grant it.
        //
        // `currentPeriodEnd: null` is the entitlement. `planFor` treats a null
        // period as never-expiring — a bought-outright seat has no renewal to
        // miss — and `subscriptionId: null` records the truth that there is no
        // subscription behind it rather than inventing one. The row is the same
        // `billing_subscription` row everything else writes, so every reader,
        // every gate and the API key mint all work unchanged.
        const outright = oneTimePlanFor(metadata.product);
        if (outright) {
          await activatePlan({
            userId,
            plan: outright,
            subscriptionId: null,
            customerId: str(
              (data.customer as { customer_id?: unknown } | undefined)
                ?.customer_id,
            ),
            status: "active",
            currentPeriodEnd: null,
            // Commercial is the licence, not a bigger catalogue: same plan, and
            // the terms — client work, a team of five — recorded on the row.
            licence: licenceForProduct(metadata.product),
          });
          await tellGuest();
          await reportSale("lifetime", outright);
          console.info(`[dodo] ${metadata.product} granted to ${userId}`);
          break;
        }

        // A subscription's money. The events above grant the plan; this is
        // where the amount is. Swapping a card is a payment too, of nothing.
        const subscribed = planForProduct(metadata.product);
        if (subscribed && str(data.subscription_id)) {
          if (data.is_update_payment_method !== true) {
            await reportSale(
              "subscription",
              subscribed,
              data.charge_type === "renewal",
            );
          }
          break;
        }

        // Re-activating here as well would mostly be harmless — but
        // "buying the template pack renewed your subscription" is the version
        // of it that is not, so only a cart our own checkout tagged `pack`
        // counts as a pack purchase.
        if (metadata.product !== "pack") break;
        // ponytail: the pack is template files delivered by Dodo's receipt, so
        // there is nothing in this app behind a gate and nowhere to record it —
        // the log line is the whole entitlement, and it is enough to answer
        // "did this person buy it" by hand. Give it a table (and a read in
        // `planFor`) the day a pack asset lives behind a login.
        await reportSale("pack", "pack");
        console.info(`[dodo] template pack purchased by ${userId}`);
        break;
      }

      default:
        // Everything else Dodo sends — opened disputes, customer updates — is
        // real, and none of it changes what this app
        // lets someone do. 200 so it is not redelivered.
        break;
    }
  } catch (err) {
    // The opposite call from the missing-`user_id` case above: this event *is*
    // processable and the write itself failed (database down, a deploy
    // mid-flight). 500 puts it back in Dodo's retry queue, which is exactly
    // what should happen — and `activatePlan` upserts, so an event that arrives
    // three times costs nothing but three writes.
    console.error(`[dodo] ${type} failed for ${userId}:`, err);
    return NextResponse.json({ error: "Retry." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

/**
 * The settled amount in major units, and its currency.
 *
 * Dodo can leave the settlement empty while a payment is pending. The charged
 * amount stands in only when it is dollars: ₹7,994 summed as $7,994 is worse
 * than a gap, and `amount`/`currency` still carry the raw charge.
 */
function revenueOf(data: Record<string, unknown>): {
  revenue: number | null;
  revenue_currency: string | null;
} {
  const settled = num(data.settlement_amount);
  if (settled !== null) {
    return {
      revenue: settled / 100,
      revenue_currency: str(data.settlement_currency),
    };
  }
  const total = data.currency === "USD" ? num(data.total_amount) : null;
  return total === null
    ? { revenue: null, revenue_currency: null }
    : { revenue: total / 100, revenue_currency: "USD" };
}

/**
 * A full refund or a lost dispute, on the same person as the sale.
 *
 * Never throws: nothing is granted or revoked here, so a Dodo or PostHog
 * failure is a missing number and not a reason for a redelivery.
 */
async function reportRefund(
  type: "refund.succeeded" | "dispute.lost",
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const paymentId = str(data.payment_id);
    const payment = paymentId ? await getPayment(paymentId) : null;
    const metadata = payment?.metadata ?? {};
    const plan =
      planForProduct(metadata.product) ?? oneTimePlanFor(metadata.product);
    if (!payment || metadata.notrack) return;
    if (!plan && metadata.product !== "pack") return;
    if (
      type === "refund.succeeded" &&
      data.is_partial !== false &&
      payment.refund_status !== "full"
    )
      return;
    await captureServer(
      "refund",
      str(metadata.user_id) ?? str(metadata.visitor) ?? `payment-${paymentId}`,
      {
        ...attributionOf(metadata),
        ...revenueOf(payment as unknown as Record<string, unknown>),
        reason: type === "dispute.lost" ? "dispute" : "refund",
        payment_id: paymentId,
        product: metadata.product,
        plan: plan ?? "pack",
      },
    );
  } catch (err) {
    console.warn(`[dodo] ${type} not reported:`, err);
  }
}

/** Non-empty string, or null — Dodo omits fields rather than nulling them. */
function str(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/**
 * A finite number, or null.
 *
 * Dodo sends amounts as minor units, and has sent them as a numeric string on
 * at least one product — `Number(null)` is 0 and `Number("")` is 0, either of
 * which would report a free sale rather than an unknown one, so both are
 * rejected before the coercion.
 */
function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = str(value);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * A date, or null — never an `Invalid Date`.
 *
 * `new Date(undefined)` is NaN-valued and passes every truthiness check, then
 * throws at the driver on the way into a `timestamptz`. Turning a missing or
 * malformed renewal date into a null column keeps a badly-shaped payload from
 * failing an activation that is otherwise perfectly good.
 */
function date(value: unknown): Date | null {
  const raw = str(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
