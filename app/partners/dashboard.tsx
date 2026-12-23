import type { ReactNode } from "react";
import { CommandLine } from "@/components/command-line";
import { PARTNER, totalsOf } from "@/lib/partners";
import type { Partner, Sales as Read } from "@/lib/server/partners";
import { Sales } from "./sales";
import { Totals } from "./totals";

const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/** A heading on the left, what it is about on the right. */
export function Section({
  title,
  lead,
  children,
}: {
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-16 grid grid-cols-1 gap-x-12 gap-y-6 border-border border-t pt-10 lg:grid-cols-[1fr_2fr]">
      <div>
        <h2 className="font-medium text-foreground text-xl tracking-[-0.01em]">
          {title}
        </h2>
        <p className="mt-2 max-w-xs text-pretty text-muted-foreground text-sm">
          {lead}
        </p>
      </div>
      {children}
    </section>
  );
}

/**
 * What one partner has sold: the same page for them and for us looking at it.
 *
 * The question it answers is "why should I believe you?", so nothing on it is
 * ours to type: every sale is read from Dodo, with the tax and the fee that
 * came out of it, down to the sum that makes the commission. And when Dodo
 * does not answer (`read` is null) it says so — a zero would read as "you sold
 * nothing".
 */
export function Dashboard({
  partner,
  read,
  children,
}: {
  partner: Partner;
  read: Read | null;
  /** Their bank account, in one place whether it is there yet or not. */
  children?: ReactNode;
}) {
  const sales = read?.bySlug.get(partner.slug) ?? [];

  const rules: [string, string][] = [
    [
      "What you earn",
      `${partner.percent}% of net: what the customer paid, minus tax and Dodo's processing fee. Discounts lower it with the price.`,
    ],
    [
      "Which sales count",
      `Any sale within ${PARTNER.cookieDays} days of the buyer clicking your link, in the same browser. If they clicked another affiliate's link after yours, it's theirs.`,
    ],
    [
      "Annual plans",
      "You earn on the first year's payment, not on renewals. Lifetime and Commercial are one payment.",
    ],
    [
      "When you're paid",
      `A sale is ready ${PARTNER.holdDays} days after it happens, in case the buyer's bank reverses it. We send everything that's ready on the ${PARTNER.payDay}th of each month once it reaches $${PARTNER.minPayout}; less than that carries over to the next month. Reversed payments earn nothing.`,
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
        <div className="mt-8">
          <Totals totals={totalsOf(sales)} />
        </div>
      ) : null}
      {children}

      {read ? (
        <>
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

      <Section
        title="How it's counted"
        lead={
          <>
            Something missing or wrong? Write to{" "}
            <a
              href="mailto:support@snapcn.dev"
              className="text-foreground underline underline-offset-4"
            >
              support@snapcn.dev
            </a>
            .
          </>
        }
      >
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
      </Section>
    </>
  );
}
