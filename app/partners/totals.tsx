import type { Totals as TotalsData } from "@/lib/partners";
import { cn } from "@/lib/utils";

const CELLS = [
  ["payable", "Ready to be paid"],
  ["holding", "On hold"],
  ["paid", "Paid out"],
] as const;

/** What is due now leads; the other two are where money is on its way to or from it. */
export function Totals({ totals }: { totals: TotalsData }) {
  return (
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1fr]">
      {CELLS.map(([key, label]) => {
        const lead = key === "payable";
        return (
          <div
            key={key}
            className={cn(
              "flex flex-col justify-between gap-8 rounded-xl p-5 sm:p-6",
              lead
                ? "bg-foreground text-background col-span-2 lg:col-span-1"
                : "bg-muted text-foreground",
            )}
          >
            <dt
              className={cn(
                "text-sm",
                lead ? "opacity-70" : "text-muted-foreground",
              )}
            >
              {label}
            </dt>
            <dd
              className={cn(
                "text-pretty tabular-nums leading-none tracking-[-0.03em]",
                lead ? "text-4xl sm:text-5xl" : "text-2xl sm:text-3xl",
              )}
            >
              {/* One currency per line-break unit: "€110.93" never splits. */}
              {totals[key].split(" + ").map((amount, i) => (
                <span key={amount} className="whitespace-nowrap">
                  {i > 0 ? <span className="opacity-40"> + </span> : null}
                  {amount}
                </span>
              ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
