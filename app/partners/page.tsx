import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { type Bank, COUNTRY_CODES, maskAccount } from "@/lib/bank";
import { countryName, isPartnerSlug, PARTNER } from "@/lib/partners";
import { isAdmin } from "@/lib/server/admin";
import { resolveCountry } from "@/lib/server/country";
import { isDbConfigured } from "@/lib/server/db";
import { partnerOf, partnerSales } from "@/lib/server/partners";
import { BankForm, type SavedBank } from "./bank-form";
import { Dashboard, Section } from "./dashboard";
import { Join } from "./join";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your affiliate page",
  robots: { index: false, follow: false },
};

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const STEPS = [
  [
    "Share your link",
    "In a post, a video, a newsletter. It works on any page.",
  ],
  [
    `Earn ${PARTNER.percent}% of every sale`,
    "Each one shows up here within a minute, with the full sum.",
  ],
  [
    `Get paid on the ${PARTNER.payDay}th`,
    "Add your bank details here and we send it every month.",
  ],
];

/**
 * `/partners` — a signed-in affiliate's own page: join, then the link, the
 * sales and the bank details, all at one address. The public pitch is
 * `/affiliates`.
 */
export default async function PartnersPage() {
  if (!isDbConfigured) notFound();
  const user = (await auth().catch(() => null))?.user;
  if (!user?.id) redirect("/signin?callbackUrl=/partners");
  // An address is what we pay and write to; a sign-in without one has neither.
  const partner = user.email
    ? await partnerOf({ id: user.id, email: user.email })
    : null;
  if (!partner && (await isAdmin())) redirect("/partners/admin");

  if (!user.email || partner?.removedAt) {
    return (
      <Notice title="This affiliate account is closed">
        {user.email
          ? "Its link no longer earns."
          : "Your sign-in has no email address, so we couldn't pay you. Sign in another way."}{" "}
        Questions? Write to support@snapcn.dev.
      </Notice>
    );
  }

  if (!partner) {
    const suggested = (user.name ?? "")
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 40);
    return (
      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-20 lg:pt-8">
        <div>
          <h1 className="text-balance font-normal text-4xl text-foreground leading-[1.06] tracking-[-0.03em] sm:text-5xl">
            Pick your link
          </h1>
          <ol className="mt-10 space-y-6">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted font-medium text-foreground text-xs tabular-nums">
                  {i + 1}
                </span>
                <div className="text-sm">
                  <p className="pt-1 font-medium text-foreground">{title}</p>
                  <p className="mt-1 max-w-xs text-pretty text-muted-foreground">
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="self-start rounded-xl border border-border bg-card p-6 sm:p-8">
          <Join
            name={user.name ?? ""}
            slug={isPartnerSlug(suggested) ? suggested : ""}
          />
        </div>
      </div>
    );
  }

  const read = await partnerSales({ only: partner.slug }).catch((err) => {
    console.error("[partners] could not read sales:", err);
    return null;
  });
  const bank = partner.payTo;
  const { country: from } = await resolveCountry(await headers()).catch(() => ({
    country: null,
  }));
  const countries = COUNTRY_CODES.map((value) => ({
    value,
    label: countryName(value),
  })).sort((a, b) => a.label.localeCompare(b.label, "en"));

  return (
    <Dashboard partner={partner} read={read}>
      <Section
        title={bank ? "Paid to" : "Add your bank account"}
        lead={`We send what's ready on the ${PARTNER.payDay}th of each month, from $${PARTNER.minPayout}, to any bank account that's yours.`}
      >
        <BankForm
          // A save remounts it, back to the summary.
          key={bank?.updatedAt}
          countries={countries}
          guess={from ?? ""}
          saved={bank && savedBank(bank)}
        />
      </Section>
    </Dashboard>
  );
}

/** The browser gets back who and where, never the numbers. */
function savedBank({ country, type, values, updatedAt }: Bank): SavedBank {
  const { holder, bankName, account, ...rest } = values;
  const { residence, street, city, region, postcode, phone } = rest;
  return {
    bankName,
    holder,
    country,
    masked: maskAccount(account),
    countryName: countryName(country),
    updated: DAY.format(new Date(updatedAt)),
    values: Object.fromEntries(
      Object.entries({
        country,
        type,
        holder,
        bankName,
        residence,
        street,
        city,
        region,
        postcode,
        phone,
      }).filter(([, value]) => value),
    ),
  };
}

function Notice({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-muted px-6 py-14 text-center">
      <h1 className="font-medium text-foreground">{title}</h1>
      <p className="mx-auto mt-1 max-w-sm text-pretty text-muted-foreground text-sm">
        {children}
      </p>
    </div>
  );
}
