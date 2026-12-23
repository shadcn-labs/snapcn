import { Menu } from "lucide-react";
import Link from "next/link";
import { UserMenu } from "@/components/auth/user-menu";
import { SearchButton } from "@/components/search-button";
import { ShadcnLabsNav } from "@/components/shadcn-labs-nav";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { NAV_LINKS, X_URL } from "@/config/site";
import { cn } from "@/lib/utils";
import { GithubButton } from "./github-button";
import { NavMobile } from "./header-nav";
import { ThemeToggle } from "./theme-toggle";

export function HeaderLogo() {
  return <ShadcnLabsNav />;
}

export function HeaderActions() {
  return (
    <div className="flex items-center gap-1.5">
      <SearchButton iconOnly className="border-transparent bg-transparent" />
      <div className="hidden sm:block">
        <GithubButton />
      </div>
      <a
        href={X_URL}
        target="_blank"
        rel="noreferrer"
        className="hidden size-9 items-center justify-center rounded-button text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-[1.125rem]"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        <span className="sr-only">snapcn on X</span>
      </a>
      <ThemeToggle />
      <div className="hidden sm:block">
        <UserMenu />
      </div>

      <Sheet>
        <SheetTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              // Where the bar stops fitting every link: `NavDesktop` starts here.
              className="min-[1100px]:hidden"
              aria-label="Open menu"
            />
          }
        >
          <Menu className="size-4" aria-hidden="true" />
        </SheetTrigger>
        <SheetContent side="right" className="bg-background">
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <NavMobile links={NAV_LINKS} />
          <div className="mt-4 flex flex-col gap-4 px-6 pb-6">
            <UserMenu className="w-full" />
            <GithubButton />
            <SheetClose
              render={
                <Link
                  href="/docs/getting-started/introduction"
                  className={cn(buttonVariants({ size: "lg" }), "h-11 w-full")}
                />
              }
            >
              Get started
            </SheetClose>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
