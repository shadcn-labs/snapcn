import Link from "next/link";
import type { ReactNode } from "react";
import { SnapCnLogo } from "@/components/snapcn-logo";

/**
 * A dashboard, not a page of the site: no navigation, no sale banner, no
 * catalogue footer. Whoever is here already sells snapcn.
 */
export default function PartnersLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-border border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            aria-label="snapcn home"
            className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            <SnapCnLogo className="h-6" />
          </Link>
          <span className="text-muted-foreground text-sm">
            Partner dashboard
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>
    </div>
  );
}
