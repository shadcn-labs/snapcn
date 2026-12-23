"use client";

import { Loader2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { addPartner, markPaid, remove } from "../actions";
import { Field, Message } from "../field";

export function AddPartner() {
  const [state, action, pending] = useActionState(addPartner, {});
  return (
    <form action={action}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <Field
          label="Name"
          name="name"
          maxLength={80}
          defaultValue={state.values?.name}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          defaultValue={state.values?.email}
        />
        <Field
          label="Link name"
          name="slug"
          maxLength={40}
          autoCapitalize="none"
          spellCheck={false}
          placeholder="acme"
          defaultValue={state.values?.slug}
        />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Add affiliate
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}

/** Two steps, the second naming what goes. */
export function Remove({ slug, name }: { slug: string; name: string }) {
  const [state, action, pending] = useActionState(remove, {});
  return (
    <details className="group text-sm">
      <summary className="w-fit cursor-pointer list-none text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
        Remove {name}
      </summary>
      <form action={action} className="mt-3">
        <input type="hidden" name="slug" value={slug} />
        <p className="max-w-md text-pretty text-muted-foreground">
          Their link stops earning and their unpaid sales are dropped. This
          can't be undone from here.
        </p>
        <Button
          type="submit"
          variant="destructive"
          className="mt-3"
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Remove
        </Button>
        <Message state={state} />
      </form>
    </details>
  );
}

/**
 * Posts the sales this page showed, not "everything payable": one that turns
 * payable while the form is open is not in the transfer that was just sent.
 */
export function RecordPayout({
  slug,
  payments,
  total,
}: {
  slug: string;
  payments: string[];
  total: string;
}) {
  const [state, action, pending] = useActionState(markPaid, {});
  return (
    <form action={action} className="mt-6">
      <input type="hidden" name="slug" value={slug} />
      {payments.map((id) => (
        <input key={id} type="hidden" name="payment" value={id} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={`Sent ${total}? Add its reference`}
          name="reference"
          maxLength={120}
          placeholder="Transfer reference from your bank"
          defaultValue={state.values?.reference}
          className="min-w-48 flex-1"
        />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Mark {total} as paid
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}
