"use client";

import { Check, Info, Landmark, Loader2, Lock } from "lucide-react";
import {
  type FormEvent,
  startTransition,
  useActionState,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  type AccountType,
  type BankField,
  bankFields,
  clean,
  countryNote,
  countryProblem,
  fieldProblem,
  flag,
  readBank,
  spaced,
} from "@/lib/bank";
import { cn } from "@/lib/utils";
import { setBank } from "./actions";
import { type Country, CountryPicker } from "./country-picker";
import { BOX } from "./field";

type Values = Record<string, string>;

export type SavedBank = {
  bankName: string;
  /** Last digits only: the rest never comes back to a browser. */
  masked: string;
  holder: string;
  country: string;
  countryName: string;
  updated: string;
  /** To fill the form with on a change, without the numbers. */
  values: Values;
};

/**
 * Where to send a partner's money. The country comes first because it decides
 * the rest: `lib/bank.ts` knows what each one's banks need, this draws it.
 */
export function BankForm({
  countries,
  saved,
  guess,
}: {
  /** Named on the server: the browser's own names can differ from Node's. */
  countries: Country[];
  saved: SavedBank | null;
  /** The country they are visiting from. */
  guess: string;
}) {
  const [editing, setEditing] = useState(!saved);
  if (saved && !editing)
    return <SavedCard saved={saved} onChange={() => setEditing(true)} />;
  return (
    <Editor
      countries={countries}
      initial={
        saved?.values ?? { country: guess, residence: guess, type: "personal" }
      }
      onCancel={saved ? () => setEditing(false) : undefined}
    />
  );
}

function SavedCard({
  saved,
  onChange,
}: {
  saved: SavedBank;
  onChange: () => void;
}) {
  return (
    <div className="self-start rounded-xl border border-border bg-card">
      <div className="flex items-center gap-4 p-5 sm:p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
          <Landmark aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground">
            {saved.bankName}
            <span className="ml-2 whitespace-nowrap font-mono text-muted-foreground text-sm tabular-nums">
              {saved.masked}
            </span>
          </p>
          <p className="mt-0.5 truncate text-muted-foreground text-sm">
            {saved.holder} · {flag(saved.country)} {saved.countryName}
          </p>
        </div>
        <Button variant="outline" onClick={onChange}>
          Change
        </Button>
      </div>
      <p className="flex items-center gap-2 border-border border-t px-5 py-3 text-muted-foreground text-xs sm:px-6">
        <Check aria-hidden className="size-3.5 text-foreground" />
        Ready for payouts. Saved {saved.updated}.
      </p>
    </div>
  );
}

function Editor({
  countries,
  initial,
  onCancel,
}: {
  countries: Country[];
  initial: Values;
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState(setBank, {});
  const [values, setValues] = useState<Values>(initial);
  /** Left at least once with something in it, or submitted. */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const form = useRef<HTMLFormElement>(null);
  const id = useId();

  const country = values.country ?? "";
  const type: AccountType =
    values.type === "business" ? "business" : "personal";
  const wrongCountry = country ? countryProblem(country) : null;
  const fields =
    country && !wrongCountry
      ? bankFields(country, type, values.residence || country)
      : { account: [], address: [] };
  const note = countryNote(country);

  const set = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setSeen((s) => new Set([...s].filter((n) => n !== name)));
  };
  const setCountry = (next: string) => {
    setSeen(new Set());
    setValues((v) => ({
      ...v,
      country: next,
      // Most people bank where they live, until they say otherwise.
      residence: !v.residence || v.residence === v.country ? next : v.residence,
    }));
  };
  const leave = (field: BankField) => {
    const typed = values[field.name] ?? "";
    if (!typed.trim()) return;
    setValues((v) => ({
      ...v,
      [field.name]: field.kind
        ? clean(field, typed)
        : spaced(field.example, clean(field, typed)),
    }));
    setSeen((s) => new Set(s).add(field.name));
  };

  /**
   * Not `<form action>`: React empties a form when its action returns, and
   * nobody should have to type an IBAN twice.
   */
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const read = readBank(values);
    if ("errors" in read) {
      setSeen(new Set(Object.keys(read.errors)));
      const first = [...fields.account, ...fields.address].find(
        (f) => read.errors[f.name],
      );
      form.current
        ?.querySelector<HTMLElement>(`[data-field="${first?.name}"]`)
        ?.focus();
      return;
    }
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.set(name, value);
    startTransition(() => action(data));
  };

  const grid = (list: BankField[]) => (
    <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
      {fill(list).map(({ field, full }) => (
        <Row
          key={field.name}
          field={field}
          full={full}
          value={values[field.name] ?? ""}
          problem={fieldProblem(field, values)}
          show={seen.has(field.name)}
          countries={countries}
          onChange={(value) => set(field.name, value)}
          onLeave={() => leave(field)}
        />
      ))}
    </div>
  );

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <Group title="Your bank">
        <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
          <div>
            <label htmlFor={id} className="block font-medium text-sm">
              Where is your bank?
            </label>
            <CountryPicker
              id={id}
              value={country}
              onChange={setCountry}
              countries={countries}
              describedBy={wrongCountry ? `${id}-error` : undefined}
              invalid={Boolean(wrongCountry)}
            />
          </div>
          <fieldset>
            <legend className="font-medium text-sm">
              Whose account is it?
            </legend>
            <div className="mt-1.5 grid h-10 grid-cols-2 gap-1 rounded-button bg-muted p-1">
              {(
                [
                  ["personal", "Mine"],
                  ["business", "My company's"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="grid cursor-pointer select-none place-items-center rounded-[4px] text-muted-foreground text-sm transition-colors has-checked:bg-card has-checked:font-medium has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-3 has-focus-visible:ring-ring/30 dark:has-checked:bg-foreground/10"
                >
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={value}
                    checked={type === value}
                    onChange={() => set("type", value)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {wrongCountry || note ? (
          <p
            id={`${id}-error`}
            className={cn(
              "mt-4 flex gap-2.5 text-pretty rounded-lg px-3.5 py-3 text-sm",
              wrongCountry
                ? "bg-destructive/10 text-destructive"
                : "bg-muted text-muted-foreground",
            )}
          >
            <span className="flex h-[1lh] items-center">
              <Info aria-hidden className="size-4" />
            </span>
            {wrongCountry ?? note}
          </p>
        ) : null}
      </Group>

      {fields.account.length > 0 ? (
        <Group title="Account">{grid(fields.account)}</Group>
      ) : null}
      {fields.address.length > 0 ? (
        <Group
          title={type === "business" ? "Company address" : "Home address"}
          lead="Banks put it on every transfer abroad."
        >
          {grid(fields.address)}
        </Group>
      ) : null}

      {fields.account.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-border border-t bg-muted/40 px-5 py-4 sm:px-6">
          <p
            role={state.error ? "alert" : undefined}
            className={cn(
              "flex min-w-0 flex-1 basis-60 gap-2 text-pretty text-xs",
              state.error ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {state.error ? null : (
              <span className="flex h-[1lh] items-center">
                <Lock aria-hidden className="size-3.5" />
              </span>
            )}
            {state.error ??
              "Only you and snapcn see this. We email you whenever it changes."}
          </p>
          <div className="flex gap-2">
            {onCancel ? (
              <Button
                type="button"
                size="lg"
                variant="ghost"
                onClick={onCancel}
              >
                Cancel
              </Button>
            ) : null}
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : null}
              Save bank account
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

/** A field with nothing to sit beside takes the whole row: no holes. */
function fill(list: BankField[]): { field: BankField; full: boolean }[] {
  let left = true;
  return list.map((field, i) => {
    const next = list[i + 1];
    const pair = next?.name === "account" && list[i + 2]?.name === "again";
    const full = field.wide || (left && (!next || next.wide || pair)) || false;
    left = full || !left;
    return { field, full };
  });
}

function Group({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-border p-5 not-first:border-t sm:p-6">
      <h3 className="font-medium text-foreground">{title}</h3>
      {lead ? (
        <p className="mt-0.5 text-muted-foreground text-sm">{lead}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Row({
  field,
  full,
  value,
  problem,
  show,
  countries,
  onChange,
  onLeave,
}: {
  field: BankField;
  full: boolean;
  value: string;
  problem: string | null;
  show: boolean;
  countries: Country[];
  onChange: (value: string) => void;
  onLeave: () => void;
}) {
  const id = useId();
  const wrong = show ? problem : null;
  const below = wrong ?? field.hint;
  const describedBy = below ? `${id}-below` : undefined;
  // Only for numbers: a tick on somebody's name would vouch for nothing.
  const right = !field.kind && !field.options && value !== "" && !problem;

  return (
    <div className={cn("min-w-0", full && "sm:col-span-2")}>
      <label
        htmlFor={id}
        className="flex items-baseline justify-between gap-3 font-medium text-sm"
      >
        {field.label}
        {field.optional ? (
          <span className="font-normal text-muted-foreground text-xs">
            Optional
          </span>
        ) : null}
      </label>
      {field.kind === "country" ? (
        <CountryPicker
          id={id}
          value={value}
          onChange={onChange}
          countries={countries}
          describedBy={describedBy}
          invalid={Boolean(wrong)}
        />
      ) : field.options ? (
        <div
          role="radiogroup"
          aria-labelledby={id}
          className="mt-1.5 grid h-10 grid-cols-2 gap-2 sm:gap-4"
        >
          {field.options.map(([option, label], i) => (
            <label
              key={option}
              className="flex cursor-pointer select-none items-center gap-2.5 rounded-button border border-border px-3 text-sm transition-[border-color,box-shadow] has-checked:border-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/30"
            >
              <input
                id={i === 0 ? id : undefined}
                data-field={i === 0 ? field.name : undefined}
                type="radio"
                name={id}
                checked={value === option}
                onChange={() => onChange(option)}
                className="size-4 accent-foreground outline-none"
              />
              <span className="truncate">{label}</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="relative">
          <Input
            id={id}
            data-field={field.name}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onLeave}
            maxLength={120}
            required={!field.optional}
            aria-invalid={wrong ? true : undefined}
            aria-describedby={describedBy}
            placeholder={field.example}
            autoComplete={field.autoComplete ?? "off"}
            autoCapitalize={field.kind ? undefined : "characters"}
            spellCheck={false}
            type={field.kind === "phone" ? "tel" : "text"}
            inputMode={field.numeric ? "numeric" : undefined}
            className={cn(
              BOX,
              "placeholder:text-muted-foreground/60",
              !field.kind && "pr-9 font-mono tabular-nums tracking-tight",
            )}
          />
          {right ? (
            <Check
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-3 mt-[3px] size-4 -translate-y-1/2 text-primary"
            />
          ) : null}
        </div>
      )}
      {below ? (
        <p
          id={describedBy}
          role={wrong ? "alert" : undefined}
          className={cn(
            "mt-1.5 text-pretty text-xs",
            wrong ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {below}
        </p>
      ) : null}
    </div>
  );
}
