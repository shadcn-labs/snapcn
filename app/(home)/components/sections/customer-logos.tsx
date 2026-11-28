/**
 * Teams that bought snapcn (live Dodo payments, work-email domains), Nov 2026.
 * Startups and agencies only: big names (a16z, Cars24, Splice…) were bought by
 * individuals and would read as an endorsement they never gave.
 *
 * Each file is the company's own header wordmark, trimmed and flattened to an
 * alpha mask, so one `bg-*` colour paints them all — light and dark alike.
 * Height = 48 / √ratio: equal visual area, so a square-ish mark (Deck)
 * isn't dwarfed by a long one (AI Employee).
 */
const CUSTOMERS = [
  { name: "Casca", file: "casca", ratio: 4.55 },
  { name: "Kanal", file: "kanal", ratio: 4 },
  { name: "Deck", file: "deck", ratio: 2.62 },
  { name: "Raedy", file: "raedy", ratio: 3.84 },
  { name: "Beventi", file: "beventi", ratio: 4.75 },
  { name: "AI Employee", file: "ai-employee", ratio: 5.47 },
];

export function CustomerLogos() {
  return (
    <section aria-label="Customers" className="section pt-10 pb-6 sm:pt-14">
      <p className="text-sm text-muted-foreground">Bought by teams at</p>
      <ul className="mt-5 grid grid-cols-2 items-center gap-x-8 gap-y-6 sm:flex sm:flex-wrap sm:gap-x-11">
        {CUSTOMERS.map((c) => {
          const h = 48 / Math.sqrt(c.ratio);
          return (
            <li key={c.file}>
              <div
                role="img"
                aria-label={c.name}
                className="bg-foreground/45 transition-colors duration-150 hover:bg-foreground/80"
                style={{
                  height: h,
                  width: h * c.ratio,
                  mask: `url(/customers/${c.file}.png) center / contain no-repeat`,
                  WebkitMask: `url(/customers/${c.file}.png) center / contain no-repeat`,
                }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
