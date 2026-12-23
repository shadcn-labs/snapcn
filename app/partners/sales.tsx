import { ChevronDown } from "lucide-react";
import {
  countryName,
  money,
  type PartnerSale,
  type SaleStatus,
} from "@/lib/partners";
import { cn } from "@/lib/utils";

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const day = (iso: string) => DAY.format(new Date(iso));

const BADGE: Record<SaleStatus, [label: string, tone: string]> = {
  payable: [
    "Ready",
    "bg-primary/10 text-primary dark:bg-primary dark:text-primary-foreground",
  ],
  paid: ["Paid", "bg-foreground text-background"],
  holding: ["On hold", "bg-muted text-foreground"],
  settling: ["Settling", "bg-muted text-muted-foreground"],
  disputed: ["Disputed", "bg-destructive/10 text-destructive"],
  reversed: ["Reversed", "bg-destructive/10 text-destructive"],
  own: ["Your purchase", "bg-muted text-muted-foreground"],
};

function Badge({ status }: { status: SaleStatus }) {
  const [label, tone] = BADGE[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 font-medium text-xs",
        tone,
      )}
    >
      {label}
    </span>
  );
}

/** The line under a status: when it moves, or where the money went. */
function detailOf(sale: PartnerSale): string | null {
  if (sale.payout)
    return `${day(sale.payout.paidAt)} · ${sale.payout.reference}`;
  if (sale.status === "holding") return `Until ${day(sale.payableOn)}`;
  if (sale.status === "settling") return "Amounts in a few days";
  return null;
}

/** The sum, in order. Null while Dodo settles the payment. */
function sumOf(sale: PartnerSale) {
  const s = sale.settled;
  if (!s) return null;
  const m = (n: number) => money(n, s.currency);
  return {
    paid: m(s.gross),
    tax: s.tax ? `−${m(s.tax)}` : m(0),
    fee: s.fee ? `−${m(s.fee)}` : m(0),
    refunded: s.refunded ? `−${m(s.refunded)}` : null,
    net: m(s.net),
  };
}

/** What the card was charged, when that was another currency. */
function chargedAs({ charged, settled }: PartnerSale): string | null {
  if (!charged || charged.currency === settled?.currency) return null;
  return money(charged.amount, charged.currency);
}

const earns = (sale: PartnerSale) =>
  sale.commission === null ? "—" : money(sale.commission, sale.currency);
const nothing = (sale: PartnerSale) => !sale.commission;

export function Sales({
  sales,
  percent,
}: {
  sales: PartnerSale[];
  percent: number;
}) {
  return (
    <>
      <SalesTable sales={sales} percent={percent} />
      <SalesList sales={sales} percent={percent} />
    </>
  );
}

/** The whole sum on every row: nothing to open, nothing to take on trust. */
function SalesTable({
  sales,
  percent,
}: {
  sales: PartnerSale[];
  percent: number;
}) {
  const TH = "px-3 pb-3 font-normal first:pl-0 last:pr-0";
  const TD = "px-3 py-4 align-top first:pl-0 last:pr-0";
  const NUM = "text-right tabular-nums whitespace-nowrap";
  const SUB = "mt-1 block text-muted-foreground text-xs";
  return (
    <table className="hidden w-full text-left text-sm lg:table">
      <thead className="border-border border-b text-muted-foreground">
        <tr>
          <th className={TH}>Sale</th>
          <th className={TH}>Country</th>
          <th className={cn(TH, NUM)}>Customer paid</th>
          <th className={cn(TH, NUM)}>Tax</th>
          <th className={cn(TH, NUM)}>Dodo fee</th>
          <th className={cn(TH, NUM)}>Net</th>
          <th className={cn(TH, NUM, "text-foreground")}>Your {percent}%</th>
          <th className={cn(TH, "pl-8")}>Status</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {sales.map((sale) => {
          const sum = sumOf(sale);
          const charged = chargedAs(sale);
          const detail = detailOf(sale);
          return (
            <tr key={sale.paymentId}>
              <td className={TD}>
                <span className="font-medium text-foreground">{sale.plan}</span>
                <span className={cn(SUB, "whitespace-nowrap")}>
                  {day(sale.at)} · …{sale.paymentId.slice(-6)}
                </span>
              </td>
              <td className={cn(TD, "text-muted-foreground")}>
                {countryName(sale.country)}
              </td>
              <td className={cn(TD, NUM)}>
                {sum?.paid ?? charged ?? "—"}
                {sum && charged ? <span className={SUB}>{charged}</span> : null}
              </td>
              <td className={cn(TD, NUM, "text-muted-foreground")}>
                {sum?.tax ?? "—"}
              </td>
              <td className={cn(TD, NUM, "text-muted-foreground")}>
                {sum?.fee ?? "—"}
              </td>
              <td className={cn(TD, NUM)}>
                {sum?.net ?? "—"}
                {sum?.refunded ? (
                  <span className={SUB}>{sum.refunded} returned</span>
                ) : null}
              </td>
              <td
                className={cn(
                  TD,
                  NUM,
                  "font-semibold",
                  nothing(sale) ? "text-muted-foreground" : "text-foreground",
                )}
              >
                {earns(sale)}
              </td>
              <td className={cn(TD, "w-44 pl-8")}>
                <span className="-my-0.5 block">
                  <Badge status={sale.status} />
                </span>
                {detail ? (
                  <span className={cn(SUB, "mt-1.5 [overflow-wrap:anywhere]")}>
                    {detail}
                  </span>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The same rows where eight columns don't fit; the sum opens under each. */
function SalesList({
  sales,
  percent,
}: {
  sales: PartnerSale[];
  percent: number;
}) {
  const example = sales.find((s) => s.settled)?.paymentId;
  return (
    <ul className="divide-y divide-border border-border border-y lg:hidden">
      {sales.map((sale) => {
        const sum = sumOf(sale);
        const charged = chargedAs(sale);
        const detail = detailOf(sale);
        const lines: [string, string][] = sum
          ? [
              ["Customer paid", sum.paid],
              ["Tax", sum.tax],
              ["Dodo fee", sum.fee],
              ...(sum.refunded
                ? ([["Returned to customer", sum.refunded]] as [
                    string,
                    string,
                  ][])
                : []),
              ["Net", sum.net],
            ]
          : [];
        return (
          <li key={sale.paymentId}>
            <details open={sale.paymentId === example} className="group">
              <summary className="flex cursor-pointer select-none list-none items-start gap-3 py-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 active:opacity-70 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">
                    {sale.plan}
                  </span>
                  <span className="mt-1 block text-pretty text-muted-foreground text-sm">
                    <span className="whitespace-nowrap">{day(sale.at)}</span> ·{" "}
                    {countryName(sale.country)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1.5">
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      nothing(sale)
                        ? "text-muted-foreground"
                        : "text-foreground",
                    )}
                  >
                    {earns(sale)}
                  </span>
                  <Badge status={sale.status} />
                </span>
                <ChevronDown
                  aria-hidden
                  className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <div className="pr-7 pb-5 text-sm">
                <dl className="space-y-2 rounded-lg bg-muted p-4">
                  {lines.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums">{value}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 border-border border-t pt-2 font-semibold first:border-0 first:pt-0">
                    <dt>{nothing(sale) ? "You earn" : `Your ${percent}%`}</dt>
                    <dd className="tabular-nums">{earns(sale)}</dd>
                  </div>
                </dl>
                <p className="mt-2.5 text-pretty text-muted-foreground text-xs">
                  {[
                    detail,
                    charged && `Charged as ${charged}`,
                    `Dodo payment …${sale.paymentId.slice(-6)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
