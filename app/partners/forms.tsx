"use client";

import { Loader2 } from "lucide-react";
import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addPartner, type FormState, markPaid, savePayTo } from "./actions";

function Field({
  label,
  className,
  ...input
}: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block font-medium text-foreground text-sm">
        {label}
      </label>
      <Input
        // Uncontrolled: a value handed back by a failed save needs a new input.
        key={String(input.defaultValue)}
        id={id}
        required
        autoComplete="off"
        // The site's input is a borderless grey pill; on this page it has to
        // read as a field beside a button.
        className="mt-1.5 h-10 rounded-button border-border bg-card"
        {...input}
      />
    </div>
  );
}

function Message({ state }: { state: FormState }) {
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={`mt-2 min-h-5 text-pretty text-sm ${state.error ? "text-destructive" : "text-muted-foreground"}`}
    >
      {state.error ?? state.done}
    </p>
  );
}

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
          Add partner
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}

/** Where to send their money. Asked of them by email, typed in by us. */
export function PayTo({ slug, payTo }: { slug: string; payTo: string | null }) {
  const [state, action, pending] = useActionState(savePayTo, {});
  return (
    <form action={action} className="mt-5">
      <input type="hidden" name="slug" value={slug} />
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label="Pay to"
          name="payTo"
          required={false}
          maxLength={300}
          spellCheck={false}
          placeholder="Wise or PayPal email, or bank details"
          defaultValue={state.values?.payTo ?? payTo ?? ""}
          className="min-w-48 flex-1"
        />
        <Button type="submit" size="lg" variant="outline" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save
        </Button>
      </div>
      <Message state={state} />
    </form>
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
    <form action={action} className="mt-2">
      <input type="hidden" name="slug" value={slug} />
      {payments.map((id) => (
        <input key={id} type="hidden" name="payment" value={id} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={`Sent ${total}? Add the transfer reference`}
          name="reference"
          maxLength={120}
          placeholder="PayPal 8XK21…"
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
