"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { join } from "./actions";
import { Field, Message } from "./field";

/** The whole sign-up: a name and a link. Bank details can wait for a sale. */
export function Join({ name, slug }: { name: string; slug: string }) {
  const [state, action, pending] = useActionState(join, {});
  const id = useId();
  return (
    <form action={action} className="space-y-5">
      <Field
        label="Your name"
        name="name"
        maxLength={80}
        autoComplete="name"
        defaultValue={state.values?.name ?? name}
      />
      <div>
        <label htmlFor={id} className="block font-medium text-sm">
          Your link
        </label>
        <div className="mt-1.5 flex h-10 items-center rounded-button border border-border bg-card pl-3 font-mono text-base transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 md:text-sm">
          <span className="shrink-0 select-none text-muted-foreground">
            snapcn.dev/?ref=
          </span>
          <input
            key={state.values?.slug}
            id={id}
            name="slug"
            required
            maxLength={40}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="yourname"
            defaultValue={state.values?.slug ?? slug}
            aria-describedby={`${id}-hint`}
            className="h-full min-w-0 flex-1 bg-transparent pr-3 text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <p id={`${id}-hint`} className="mt-1.5 text-muted-foreground text-xs">
          Letters, numbers, - and _. You can't change it later.
        </p>
      </div>
      <div>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Get my link
        </Button>
        <Message state={state} />
        <p className="text-pretty text-muted-foreground text-xs">
          By joining you agree to the{" "}
          <Link
            href="/affiliates#terms"
            className="text-foreground underline underline-offset-4"
          >
            affiliate terms
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
