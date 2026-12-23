"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { FormState } from "./actions";

/** The site's input is a borderless grey pill; here it has to read as a field. */
export const BOX = "mt-1.5 h-10 rounded-button border-border bg-card";

export function Field({
  label,
  hint,
  className,
  ...input
}: { label: string; hint?: string } & React.ComponentProps<typeof Input>) {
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
        className={BOX}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Message({
  state,
  className,
}: {
  state: FormState;
  className?: string;
}) {
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={cn(
        "mt-2 min-h-5 text-pretty text-sm",
        state.error ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      {state.error ?? state.done}
    </p>
  );
}
