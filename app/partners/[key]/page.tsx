import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { isAdmin } from "@/lib/server/admin";
import { isDbConfigured } from "@/lib/server/db";
import { partnerByKey, partnerSales } from "@/lib/server/partners";
import { cn } from "@/lib/utils";
import { BankDetails } from "../admin/bank-details";
import { Dashboard, Section } from "../dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Affiliate",
  robots: { index: false, follow: false },
};

/** `/partners/<key>` — one partner's page, as we see it. Theirs is `/partners`. */
export default async function PartnerPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  if (!(await isAdmin())) redirect("/partners");
  const { key } = await params;
  const partner = isDbConfigured ? await partnerByKey(key) : null;
  if (!partner) notFound();
  const read = await partnerSales({ only: partner.slug }).catch((err) => {
    console.error("[partners] could not read sales:", err);
    return null;
  });

  return (
    <>
      <Link
        href="/partners/admin"
        className={cn(buttonVariants({ variant: "outline" }), "mb-8")}
      >
        All affiliates
      </Link>
      <Dashboard partner={partner} read={read}>
        <Section title="Bank account" lead={partner.email}>
          <BankDetails bank={partner.payTo} />
        </Section>
      </Dashboard>
    </>
  );
}
