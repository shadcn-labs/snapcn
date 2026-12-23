import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommandLine } from "@/components/command-line";
import { PARTNER, totalsOf } from "@/lib/partners";
import { isDbConfigured } from "@/lib/server/db";
import { partnerByKey, partnerSales } from "@/lib/server/partners";
import { Totals } from "../totals";
import { Sales } from "./sales";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your sales",
  robots: { index: false, follow: false },
  // The address is the password; no other site gets it as a referrer.
  referrer: "no-referrer",
};

const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
/**
 * `/partners/<key>` — what one partner has sold, for that partner.
 *
 * The question it answers is "why should I believe you?", so nothing on it is
 * ours to type: every sale is read from Dodo, with the tax and the fee that
 * came out of it, down to the sum that makes the commission. And when Dodo
 * does not answer it says so — a zero here would read as "you sold nothing".
 */
export default async function PartnerPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const partner = isDbConfigured ? await partnerByKey(key) : null;
  if (!partner) notFound();

  const read = await partnerSales({ only: partner.slug }).catch((err) => {
    console.error("[partners] could not read sales:", err);
    return null;
  });
  const sales = read?.bySlug.get(partner.slug) ?? [];

  const rules: [string, string][] = [
    [
      "What you earn",
      `${partner.percent}% of net: what the customer paid, minus tax and Dodo's processing fee. Discounts lower it with the price.`,
    ],
    [
      "Which sales count",
      `The buyer's last link before paying was yours, or the first link that ever brought them was, within ${PARTNER.cookieDays} days in the same browser. If two partners qualify, the last link wins.`,
    ],
    [
      "Annual plans",
      "You earn on the first year's payment, not on renewals. Lifetime and Commercial are one payment.",
    ],
    [
      "When you're paid",
      `A sale is ready ${PARTNER.holdDays} days after it happens, in case the buyer's bank reverses it. We send everything that's ready on the ${PARTNER.payDay}th of each month. Reversed payments earn nothing.`,
    ],
    [
      "Your own purchases",
      "They show up here so you can test your link, but earn nothing.",
    ],
  ];

  return (
    <>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <h1 className="text-balance font-normal text-4xl text-foreground leading-[1.06] tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-5xl">
          {partner.name}
        </h1>
        <div className="w-full lg:w-96">
          <p className="mb-1.5 text-muted-foreground text-sm">
            Your link. <code>?ref={partner.slug}</code> works on any page
          </p>
          <CommandLine
            className="items-center bg-card py-2"
            command={`https://snapcn.dev/?ref=${partner.slug}`}
          />
        </div>
      </div>

      {read ? (
        <>
          <div className="mt-8">
            <Totals totals={totalsOf(sales)} />
          </div>
          <div className="mt-12 mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="font-medium text-foreground text-xl tracking-[-0.01em]">
              {sales.length === 1 ? "1 sale" : `${sales.length} sales`}
            </h2>
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <span aria-hidden className="size-1.5 rounded-full bg-primary" />
              <span>
                Read from Dodo, our payment processor, at{" "}
                <span className="whitespace-nowrap tabular-nums">
                  {TIME.format(read.readAt)} UTC
                </span>
              </span>
            </p>
          </div>
          {sales.length > 0 ? (
            <Sales sales={sales} percent={partner.percent} />
          ) : (
            <div className="rounded-xl bg-muted px-6 py-14 text-center">
              <p className="font-medium text-foreground">No sales yet</p>
              <p className="mx-auto mt-1 max-w-sm text-pretty text-muted-foreground text-sm">
                Share your link. A sale appears here within a minute of the
                payment, and we email you.
              </p>
            </div>
          )}
        </>
      ) : (
        <div
          role="alert"
          className="mt-8 rounded-xl bg-muted px-6 py-14 text-center"
        >
          <p className="font-medium text-foreground">
            Dodo isn't answering right now
          </p>
          <p className="mx-auto mt-1 max-w-sm text-pretty text-muted-foreground text-sm">
            Your sales are safe, we just can't read them this minute. Reload the
            page to try again.
          </p>
        </div>
      )}

      <div className="mt-16 grid gap-x-12 gap-y-6 border-border border-t pt-10 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="font-medium text-foreground text-xl tracking-[-0.01em]">
            How it's counted
          </h2>
          <p className="mt-2 max-w-xs text-pretty text-muted-foreground text-sm">
            Something missing or wrong? Write to{" "}
            <a
              href="mailto:support@snapcn.dev"
              className="text-foreground underline underline-offset-4"
            >
              support@snapcn.dev
            </a>
            . Keep this page's address private: anyone who has it can see your
            sales.
          </p>
        </div>
        <dl className="grid gap-x-10 gap-y-7 text-sm sm:grid-cols-2">
          {rules.map(([term, value]) => (
            <div key={term}>
              <dt className="font-medium text-foreground">{term}</dt>
              <dd className="mt-1 text-pretty text-muted-foreground leading-relaxed">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
