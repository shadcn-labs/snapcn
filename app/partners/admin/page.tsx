import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { CommandLine } from "@/components/command-line";
import { buttonVariants } from "@/components/ui/button";
import { PARTNER, reachesMinimum, totalsOf } from "@/lib/partners";
import { isAdmin } from "@/lib/server/admin";
import { isDbConfigured } from "@/lib/server/db";
import { listPartners, partnerSales } from "@/lib/server/partners";
import { cn } from "@/lib/utils";
import { Totals } from "../totals";
import { BankDetails } from "./bank-details";
import { AddPartner, RecordPayout, Remove } from "./forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Affiliates",
  robots: { index: false, follow: false },
};

/** `/partners/admin` — ours: what each partner is owed, where to send it, and that it was sent. */
export default async function PartnersAdminPage() {
  if (!isDbConfigured) notFound();
  const session = await auth().catch(() => null);
  if (!session?.user) redirect("/signin?callbackUrl=/partners/admin");
  if (!(await isAdmin())) notFound();

  const [partners, sales] = await Promise.all([
    listPartners(),
    partnerSales().catch((err) => {
      console.error("[partners] could not read sales:", err);
      return null;
    }),
  ]);

  return (
    <>
      <h1 className="font-normal text-4xl text-foreground leading-[1.06] tracking-[-0.03em] sm:text-5xl">
        Affiliates
      </h1>
      <p className="mt-3 max-w-xl text-pretty text-muted-foreground">
        Pay what is ready on the {PARTNER.payDay}th, from ${PARTNER.minPayout}{" "}
        each. People join by themselves at snapcn.dev/affiliates; add someone
        here to do it for them.
      </p>
      <div className="mt-8">
        <AddPartner />
      </div>

      {sales ? null : (
        <p role="alert" className="mt-10 text-destructive text-sm">
          Dodo didn't answer, so sales are missing below. Reload to try again.
        </p>
      )}
      {partners.length === 0 ? (
        <div className="mt-12 rounded-xl bg-muted px-6 py-14 text-center">
          <p className="font-medium text-foreground">No affiliates yet</p>
          <p className="mt-1 text-muted-foreground text-sm">
            They show up here as they join.
          </p>
        </div>
      ) : (
        <ul className="mt-12 divide-y divide-border border-border border-t">
          {partners.map((partner) => {
            const theirs = sales?.bySlug.get(partner.slug) ?? [];
            const totals = totalsOf(theirs);
            const due = theirs.filter((s) => s.status === "payable");
            return (
              <li key={partner.slug} className="py-10">
                <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-medium text-foreground text-xl tracking-[-0.01em]">
                      {partner.name}
                    </h2>
                    <p className="mt-1 truncate text-muted-foreground text-sm">
                      {partner.email} · {partner.percent}% ·{" "}
                      {sales === null
                        ? "sales unknown"
                        : theirs.length === 1
                          ? "1 sale"
                          : `${theirs.length} sales`}
                    </p>
                  </div>
                  <Link
                    href={`/partners/${partner.key}`}
                    prefetch={false}
                    className={cn(buttonVariants({ variant: "outline" }))}
                  >
                    Open their page
                  </Link>
                </div>
                {sales ? <Totals totals={totals} /> : null}
                <div className="mt-2 grid items-start gap-2 lg:grid-cols-2">
                  <BankDetails bank={partner.payTo} />
                  <CommandLine
                    className="items-center bg-card py-2"
                    command={`https://snapcn.dev/?ref=${partner.slug}`}
                  />
                </div>
                {/* Only the page holds the minimum: once money is sent, recording
                    it must work even if a sale was reversed since. */}
                {due.length > 0 && !reachesMinimum(due) ? (
                  <p className="mt-6 text-muted-foreground text-sm">
                    Under the ${PARTNER.minPayout} minimum. Nothing to send yet;
                    it carries over to next month.
                  </p>
                ) : due.length > 0 ? (
                  <RecordPayout
                    // A new form per batch, so a paid one's text is gone.
                    key={due.map((s) => s.paymentId).join()}
                    slug={partner.slug}
                    payments={due.map((s) => s.paymentId)}
                    total={totals.payable}
                  />
                ) : null}
                <div className="mt-6">
                  <Remove slug={partner.slug} name={partner.name} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
