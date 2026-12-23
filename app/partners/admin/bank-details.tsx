import { CopyButton } from "@/components/docs/copy-button";
import { type Bank, bankRows, countryNote, flag } from "@/lib/bank";
import { countryName } from "@/lib/partners";

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A partner's bank details in full, for typing into a transfer. Ours only. */
export function BankDetails({ bank }: { bank: Bank | null }) {
  if (!bank)
    return (
      <p className="self-start rounded-xl bg-muted px-5 py-4 text-muted-foreground text-sm">
        No bank account yet. They add it on their own page.
      </p>
    );
  const rows = bankRows(bank);
  const note = countryNote(bank.country);
  return (
    <div className="rounded-xl bg-muted px-5 py-3 text-sm">
      <div className="flex min-h-11 items-center justify-between gap-4 border-border border-b py-1.5">
        <p className="min-w-0 truncate font-medium text-foreground">
          {flag(bank.country)} {countryName(bank.country)}
          <span className="font-normal text-muted-foreground">
            {bank.type === "business" ? " · Company" : " · Personal"}
          </span>
        </p>
        <span className="flex shrink-0 items-center gap-2 text-muted-foreground text-xs">
          Copy all
          <CopyButton
            value={[["Bank country", countryName(bank.country)], ...rows]
              .map((row) => row.join(": "))
              .join("\n")}
          />
        </span>
      </div>
      <dl className="divide-y divide-border">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex min-h-10 items-center gap-4 py-1 sm:gap-6"
          >
            <dt className="w-28 shrink-0 text-pretty text-muted-foreground sm:w-40">
              {label}
            </dt>
            <dd className="min-w-0 flex-1 text-foreground tabular-nums [overflow-wrap:anywhere]">
              {value}
            </dd>
            <CopyButton value={value} className="shrink-0" />
          </div>
        ))}
      </dl>
      <p className="text-pretty border-border border-t py-2.5 text-muted-foreground text-xs">
        Saved by them on {DAY.format(new Date(bank.updatedAt))}.
        {note ? ` They were told: “${note}”` : null}
      </p>
    </div>
  );
}
