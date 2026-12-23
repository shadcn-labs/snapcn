import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { SnapCnLogo } from "@/components/snapcn-logo";

/**
 * A dashboard, not a page of the site: no navigation, no sale banner, no
 * catalogue footer. Whoever is here already sells snapcn.
 *
 * The header says who is signed in, because the page depends on it entirely.
 * `ph-no-capture` keeps names and bank details out of session replay.
 */
export default async function PartnersLayout({
  children,
}: {
  children: ReactNode;
}) {
  const email = (await auth().catch(() => null))?.user?.email;
  return (
    <div className="ph-no-capture flex min-h-dvh flex-col">
      <header className="border-border border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <Link
            href="/"
            aria-label="snapcn home"
            className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            <SnapCnLogo className="h-6" />
          </Link>
          <span className="min-w-0 truncate text-muted-foreground text-sm">
            {email ?? "Affiliates"}
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>
    </div>
  );
}
