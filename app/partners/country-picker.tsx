"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search } from "lucide-react";
import { useState } from "react";
import { flag } from "@/lib/bank";
import { cn } from "@/lib/utils";
import { BOX } from "./field";

export type Country = { value: string; label: string };

/** What people type that the official name does not contain. */
const ALSO: Record<string, string> = {
  AE: "uae emirates dubai",
  CD: "drc congo",
  CI: "ivory coast",
  CZ: "czech republic",
  GB: "uk britain england scotland wales",
  HK: "hong kong",
  KR: "south korea",
  LA: "laos",
  MK: "macedonia",
  MM: "burma",
  NL: "holland",
  RU: "russian",
  SZ: "swaziland",
  TR: "turkey turkiye",
  US: "usa america",
  VN: "viet nam",
};

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Names that start with it first: Enter on "uni" is not for Réunion. */
function search(countries: Country[], query: string): Country[] {
  const q = plain(query.trim());
  if (!q) return countries;
  const rank = ({ value, label }: Country) => {
    const name = plain(label);
    if (value.toLowerCase() === q || name.startsWith(q)) return 0;
    if (name.includes(` ${q}`) || ALSO[value]?.split(" ").includes(q)) return 1;
    return name.includes(q) || ALSO[value]?.includes(q) ? 2 : 3;
  };
  return countries
    .map((country) => ({ country, at: rank(country) }))
    .filter(({ at }) => at < 3)
    .sort((a, b) => a.at - b.at)
    .map(({ country }) => country);
}

export function CountryPicker({
  id,
  value,
  onChange,
  countries,
  describedBy,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (country: string) => void;
  countries: Country[];
  describedBy?: string;
  invalid?: boolean;
}) {
  const [query, setQuery] = useState("");
  const selected = countries.find((c) => c.value === value) ?? null;
  return (
    <Combobox.Root
      items={countries}
      value={selected}
      onValueChange={(next) => next && onChange(next.value)}
      isItemEqualToValue={(a, b) => a.value === b.value}
      filteredItems={search(countries, query)}
      inputValue={query}
      onInputValueChange={setQuery}
      onOpenChangeComplete={(open) => !open && setQuery("")}
      autoHighlight
    >
      <Combobox.Trigger
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(
          BOX,
          "flex w-full items-center gap-2.5 border px-3 text-left text-base outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive data-popup-open:border-ring md:text-sm",
        )}
      >
        {selected ? (
          <>
            <span aria-hidden className="text-lg leading-none">
              {flag(selected.value)}
            </span>
            <span className="min-w-0 flex-1 truncate">{selected.label}</span>
          </>
        ) : (
          <span className="flex-1 text-muted-foreground">Choose a country</span>
        )}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} align="start" className="z-50">
          <Combobox.Popup className="ph-no-capture w-(--anchor-width) min-w-64 origin-(--transform-origin) overflow-hidden rounded-xl bg-popover text-popover-foreground text-sm shadow-lg ring-1 ring-foreground/10 transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
            <div className="flex items-center gap-2.5 border-border border-b px-3.5">
              <Search aria-hidden className="size-4 text-muted-foreground" />
              <Combobox.Input
                placeholder="Search countries"
                aria-label="Search countries"
                className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
              />
            </div>
            <Combobox.Empty className="px-3.5 py-6 text-center text-muted-foreground empty:hidden">
              No country by that name.
            </Combobox.Empty>
            <Combobox.List className="max-h-[min(18rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 empty:p-0">
              {(country: Country) => (
                <Combobox.Item
                  key={country.value}
                  value={country}
                  className="flex min-h-9 cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 outline-none data-highlighted:bg-muted"
                >
                  <span aria-hidden className="text-lg leading-none">
                    {flag(country.value)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {country.label}
                  </span>
                  <Combobox.ItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
