/**
 * Where a partner's money goes, country by country.
 *
 * One table (`RULES`) says what a bank in each country needs to accept a SWIFT
 * transfer. The form, the checks and our own view of the details are all drawn
 * from it, so none of them can disagree. Checked hard on the way in, because
 * the failure is slow and costly: a wrong digit comes back weeks later, less
 * two banks' fees.
 *
 * Sources: the SWIFT IBAN registry (v101), Column's and East West Bank's
 * country requirements for wires, Stripe's account formats. Read 2026-12-23.
 */

import { countryName } from "@/lib/partners";

export type AccountType = "personal" | "business";

export type Bank = {
  /** ISO code of the country the account is in. */
  country: string;
  type: AccountType;
  /** By field name, cleaned: no spaces or dashes in a number. */
  values: Record<string, string>;
  /** ISO time. Shown beside the details, so a fresh change is noticed. */
  updatedAt: string;
};

export type BankField = {
  name: string;
  label: string;
  /**
   * The placeholder. A value of the same length is shown with its spacing. For
   * a `code` it has to pass its own check (`bank.test.ts` holds it to that).
   */
  example?: string;
  hint?: string;
  /** What is wrong with a cleaned value, or null. */
  check?: (value: string, all: Record<string, string>) => string | null;
  optional?: true;
  options?: [value: string, label: string][];
  /** How it is cleaned. A code loses its spaces and dashes. */
  kind?: "code" | "text" | "phone" | "country";
  numeric?: true;
  wide?: true;
  autoComplete?: string;
};

const compact = (value: string) =>
  value
    .normalize("NFKC")
    // Arabic and Persian keyboards have their own digits.
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) =>
      String(d.charCodeAt(0) & 0xf),
    )
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toUpperCase();

export function clean(field: BankField, value = ""): string {
  if (field.kind === "phone")
    return value
      .trim()
      .replace(/^00/, "+")
      .replace(/[^\d+]/g, "");
  if (field.kind) return value.normalize("NFC").replace(/\s+/g, " ").trim();
  return compact(value).replace(/^IBAN/, "");
}

/** A value with its example's spacing: DE89 3704 0044…, 062-000. */
export function spaced(example: string | undefined, value: string): string {
  if (!example || compact(example).length !== value.length) return value;
  let i = 0;
  return example.replace(/[\p{L}\p{N}]/gu, () => value[i++]);
}

// ---------------------------------------------------------------- the checks

const mod97 = (value: string) => {
  let rest = 0;
  for (const c of value) {
    const n = Number.parseInt(c, 36);
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest;
};

/** ISO 13616: move the first four to the end, letters to numbers, mod 97 = 1. */
export const isIban = (value: string) =>
  /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value) &&
  mod97(value.slice(4) + value.slice(0, 4)) === 1;

/** Digits (or Brazil's letters, which count from "0") times repeating weights. */
const weigh = (value: string, weights: number[]) =>
  [...value].reduce(
    (sum, c, i) => sum + (c.charCodeAt(0) - 48) * weights[i % weights.length],
    0,
  );

const isRouting = (v: string) => weigh(v, [3, 7, 1]) % 10 === 0;

const isClabe = (v: string) =>
  [...v.slice(0, 17)].reduce(
    (sum, d, i) => sum + ((Number(d) * [3, 7, 1][i % 3]) % 10),
    Number(v[17]),
  ) %
    10 ===
  0;

/** Bank and branch, then the account, each with a check digit. */
const isCbu = (v: string) =>
  (weigh(v.slice(0, 7), [7, 1, 3, 9]) + Number(v[7])) % 10 === 0 &&
  (weigh(v.slice(8, 21), [3, 9, 7, 1]) + Number(v[21])) % 10 === 0;

const isCuit = (v: string) => {
  const n = 11 - (weigh(v.slice(0, 10), [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) % 11);
  return Number(v[10]) === (n === 11 ? 0 : n === 10 ? 9 : n);
};

const isRut = (v: string) => {
  const n =
    11 -
    (weigh([...v.slice(0, -1)].reverse().join(""), [2, 3, 4, 5, 6, 7]) % 11);
  return v.at(-1) === (n === 11 ? "0" : n === 10 ? "K" : String(n));
};

/** CPF and CNPJ: two check digits, each over everything before it. */
const isBrazilian = (v: string) => {
  const digit = (body: string) => {
    const weights = [...body].map((_, i) =>
      v.length === 11 ? body.length + 1 - i : ((body.length - 1 - i) % 8) + 2,
    );
    const rest = weigh(body, weights) % 11;
    return String(rest < 2 ? 0 : 11 - rest);
  };
  const body = v.slice(0, -2);
  const first = digit(body);
  return v.slice(-2) === first + digit(body + first) && !/^(.)\1+$/.test(v);
};

const TYPO = "There's a typo in this. Copy it from your bank.";

type More = Partial<BankField> & { valid?: (value: string) => boolean };

/** A number of a known length. `valid` is its check digit, where it has one. */
const digits = (
  name: string,
  label: string,
  length: number | [min: number, max: number],
  example: string,
  { valid, ...more }: More = {},
): BankField => {
  const [min, max] = typeof length === "number" ? [length, length] : length;
  return {
    name,
    label,
    example,
    numeric: true,
    check: (v) => {
      if (!/^\d+$/.test(v)) return "Use digits only.";
      if (v.length < min || v.length > max)
        return `This should be ${min === max ? min : `${min} to ${max}`} digits. You have ${v.length}.`;
      return valid && !valid(v) ? TYPO : null;
    },
    ...more,
  };
};

/** Anything with letters in it. */
const code = (
  name: string,
  label: string,
  pattern: RegExp,
  example: string,
  problem: string,
  { valid, ...more }: More = {},
): BankField => ({
  name,
  label,
  example,
  check: (v) => (!pattern.test(v) ? problem : valid && !valid(v) ? TYPO : null),
  ...more,
});

/**
 * Transfers carry Latin letters only. An é gets through; 山田 or Иван comes
 * back as question marks, and then the whole transfer does.
 */
const latin = (value: string) =>
  /^[\p{Script=Latin}\p{M}\p{N}\p{P}\p{Zs}+`´ʻʼ]*$/u.test(value)
    ? null
    : "Write this in Latin letters (A to Z), as on your bank card.";

const words = (
  name: string,
  label: string,
  more: Partial<BankField> = {},
): BankField => ({
  name,
  label,
  kind: "text",
  check: (v) => latin(v) ?? (v.length < 2 ? "Write this in full." : null),
  ...more,
});

// ------------------------------------------------------------------ the IBAN

/** The registry's structures: `n` digits, `a` letters, `c` either. */
const IBANS = new Map(
  "AD8n12c AE19n AL8n16c AT16n AZ4a20c BA16n BE12n BG4a6n8c BH4a14c BI23n BR23n1a1c BY4c4n16c CH5n12c CR18n CY8n16c CZ20n DE18n DJ23n DK14n DO4c20n EE16n EG25n ES20n FI14n FK2a12n FO14n FR10n11c2n GB4a14n GE2a16n GI4a15c GL14n GR7n16c GT24c HN4a20n HR17n HU24n IE4a14n IL19n IQ4a15n IS22n IT1a10n12c JO4a4n18c KW4a22c KZ3n13c LB4n20c LC4a24c LI5n12c LT16n LU3n13c LV4a13c LY21n MC10n11c2n MD20c ME18n MK3n10c2n MN16n MR23n MT4a5n18c MU4a19n3a NI4a20n NL4a10n NO11n OM3n16c PK4a16c PL24n PS4a21c PT21n QA4a21c RO4a16c RS18n RU14n15c SA2n18c SC4a20n3a SD14n SE20n SI15n SK20n SM1a10n12c SO19n ST21n SV4a20n TL19n TN20n TR6n16c UA6n19c VA18n VG4a16n XK16n YE4a4n18c"
    .split(" ")
    .map((s) => [
      s.slice(0, 2),
      [...s.slice(2).matchAll(/(\d+)([nac])/g)].map(
        ([, n, kind]) => [Number(n), kind] as const,
      ),
    ]),
);

/** Has an IBAN on paper; banks there still use the old number too. */
const EITHER = new Set(
  "BI DJ FK HN LC LY MN NI OM RU SC SD SO ST SV TL YE".split(" "),
);

/** Territories that bank under another country's code. */
const UNDER: Record<string, string> = {
  AX: "FI",
  BL: "FR",
  GF: "FR",
  GG: "GB",
  GP: "FR",
  IM: "GB",
  JE: "GB",
  MF: "FR",
  MQ: "FR",
  NC: "FR",
  PF: "FR",
  PM: "FR",
  RE: "FR",
  SJ: "NO",
  TF: "FR",
  WF: "FR",
  YT: "FR",
};

/** Places whose banks are often a branch with the parent's SWIFT code. */
const SWIFT_ALSO: Record<string, string> = {
  AS: "US",
  CC: "AU",
  CX: "AU",
  FM: "US",
  FO: "DK",
  GL: "DK",
  GU: "US",
  MC: "FR",
  MH: "US",
  MP: "US",
  NF: "AU",
  NU: "NZ",
  PR: "US",
  PW: "US",
  SM: "IT",
  TK: "NZ",
  VA: "IT",
  VI: "US",
};

const ibanCountry = (country: string) => UNDER[country] ?? country;

export const usesIban = (country: string) =>
  IBANS.has(ibanCountry(country)) && !EITHER.has(country);

const ibanLength = (cc: string) =>
  (IBANS.get(cc) ?? []).reduce((sum, [n]) => sum + n, 4);

/** A made-up IBAN of the right shape, with real check digits. */
function exampleIban(cc: string): string {
  const bban = (IBANS.get(cc) ?? [])
    .map(([n, kind]) => (kind === "a" ? "A" : "0").repeat(n))
    .join("");
  const check = String(98 - mod97(`${bban}${cc}00`)).padStart(2, "0");
  return `${cc}${check}${bban}`.replace(/(.{4})(?=.)/g, "$1 ");
}

/** "This is an IBAN from Lithuania": the country above is the thing to fix. */
const elsewhere = (value: string, country: string) =>
  isIban(value) && value.slice(0, 2) !== ibanCountry(country)
    ? `This account is in ${countryName(value.slice(0, 2))}. Choose that country above.`
    : null;

function iban(country: string): BankField {
  const cc = ibanCountry(country);
  return {
    name: "account",
    label: "IBAN",
    example: exampleIban(cc),
    hint: "In your bank app, under account details.",
    wide: true,
    check: (v) => {
      const other = elsewhere(v, country);
      if (other) return other;
      if (!v.startsWith(cc)) return `This should start with ${cc}.`;
      if (v.length !== ibanLength(cc))
        return `This should be ${ibanLength(cc)} characters. You have ${v.length}.`;
      return isIban(v) ? null : TYPO;
    },
  };
}

/** Where there is no fixed length to hold a number to. */
const plain = (country: string): BankField => ({
  name: "account",
  label: IBANS.has(country) ? "Account number or IBAN" : "Account number",
  example: "0123456789",
  hint: "Not the number on your card.",
  check: (v) => {
    if (!/^[A-Z0-9]{4,34}$/.test(v)) return "This doesn't look complete.";
    if (IBANS.has(country) && v.startsWith(country) && !isIban(v)) return TYPO;
    return elsewhere(v, country);
  },
});

/** Francophone and Lusophone Africa: the national number, or its IBAN form. */
const rib = (
  label: string,
  length: number,
  ibanLen: number,
  example: string,
): BankField => ({
  name: "account",
  label: `${label} or IBAN`,
  example,
  wide: true,
  check: (v) => {
    if (v.length === ibanLen && /^[A-Z]{2}\d{2}/.test(v))
      return isIban(v) ? null : TYPO;
    return v.length === length && /^[A-Z0-9]+$/.test(v)
      ? null
      : `This should be ${length} characters, or ${ibanLen} for an IBAN. You have ${v.length}.`;
  },
});

// ------------------------------------------------------------- the countries

type Rule = {
  account?: BankField;
  /** The bank's own codes, asked for before the account. */
  codes?: BankField[];
  /** The holder's: banks there hold the money until they have it. */
  id?: Record<AccountType, BankField | null>;
  /** The country's dialling code, where the bank rings before it pays out. */
  phone?: string;
  swift?: "optional" | "none";
  note?: string;
};

const account = (
  length: number | [number, number],
  example: string,
  more: More = {},
) => digits("account", "Account number", length, example, more);

const taxId = { hint: "Your bank needs it to accept money from abroad." };

const CHECKING: BankField = {
  name: "accountType",
  label: "Kind of account",
  options: [
    ["Savings", "Savings"],
    ["Checking", "Checking"],
  ],
};

const BRANCH: BankField = code(
  "branchCode",
  "Branch code",
  /^[A-Z0-9]{2,15}$/,
  "001",
  "This doesn't look like a branch code.",
  { optional: true, hint: "If your bank uses one." },
);

const TRANSIT: BankField = { ...BRANCH, label: "Transit or branch number" };

const US: Rule = {
  codes: [
    digits("routing", "Routing number", 9, "110000000", {
      valid: isRouting,
      hint: "The one for wires, if your bank has two.",
    }),
  ],
  account: account([4, 17], "000123456789"),
  swift: "optional",
};

const AU: Rule = {
  codes: [digits("bsb", "BSB", 6, "062-000")],
  account: account([4, 10], "12345678"),
};

/** West Africa's shared franc. */
const UEMOA: Rule = {
  account: rib("RIB", 24, 28, "XX000 00000 000000000000 00"),
};
/** Central Africa's. */
const CEMAC: Rule = {
  account: rib("RIB", 23, 27, "00000 00000 00000000000 00"),
};

const REFUSED =
  "Banks often refuse transfers to this country. If you have an account somewhere else, use that one.";

const RULES: Record<string, Rule> = {
  // Americas
  US,
  AS: US,
  GU: US,
  MP: US,
  PR: US,
  VI: US,
  CA: {
    codes: [
      digits("institution", "Institution number", 3, "001"),
      digits("transit", "Transit number", 5, "00012"),
    ],
    account: account([5, 12], "1234567"),
  },
  MX: {
    account: digits("account", "CLABE", 18, "032180000118359719", {
      valid: isClabe,
      hint: "18 digits, in your bank app.",
      wide: true,
    }),
  },
  AR: {
    account: digits("account", "CBU", 22, "0110000600000000000000", {
      valid: isCbu,
      hint: "22 digits, in your bank app.",
      wide: true,
    }),
    id: {
      personal: digits("taxId", "CUIL or CUIT", 11, "20-12345678-6", {
        valid: isCuit,
        ...taxId,
      }),
      business: digits("taxId", "CUIT", 11, "30-12345678-1", {
        valid: isCuit,
        ...taxId,
      }),
    },
    phone: "+54",
  },
  BR: {
    id: {
      personal: digits("taxId", "CPF", 11, "111.444.777-35", {
        valid: isBrazilian,
        ...taxId,
      }),
      // Letters since July 2026.
      business: code(
        "taxId",
        "CNPJ",
        /^[A-Z0-9]{12}\d{2}$/,
        "11.222.333/0001-81",
        "A CNPJ has 14 characters.",
        { valid: isBrazilian, ...taxId },
      ),
    },
    phone: "+55",
  },
  CL: {
    id: {
      personal: code(
        "taxId",
        "RUT",
        /^\d{7,8}[\dK]$/,
        "12.345.678-5",
        "A RUT looks like 12.345.678-5.",
        { valid: isRut, ...taxId },
      ),
      business: code(
        "taxId",
        "Company RUT",
        /^\d{7,8}[\dK]$/,
        "76.123.456-0",
        "A RUT looks like 76.123.456-0.",
        { valid: isRut, ...taxId },
      ),
    },
    phone: "+56",
  },
  CO: {
    id: {
      personal: digits("taxId", "Cédula", [6, 11], "1.234.567.890", taxId),
      business: digits("taxId", "NIT", [9, 10], "900.123.456-7", taxId),
    },
    phone: "+57",
  },
  CR: {
    id: {
      personal: digits(
        "taxId",
        "Cédula or DIMEX",
        [9, 12],
        "1-0234-0567",
        taxId,
      ),
      business: digits("taxId", "Cédula jurídica", 10, "3-101-123456", taxId),
    },
  },
  DO: {
    codes: [CHECKING],
    id: {
      personal: code(
        "taxId",
        "Cédula or passport",
        /^(\d{11}|[A-Z0-9]{9})$/,
        "001-1234567-8",
        "A cédula has 11 digits, a passport 9 characters.",
        taxId,
      ),
      business: digits("taxId", "RNC", 9, "1-31-12345-6", taxId),
    },
    phone: "+1",
  },
  HN: {
    codes: [CHECKING],
    id: {
      personal: digits(
        "taxId",
        "Identity number",
        13,
        "0801-1990-12345",
        taxId,
      ),
      business: digits("taxId", "RTN", 14, "08011990123456", taxId),
    },
  },
  JM: {
    codes: [
      CHECKING,
      digits("branchCode", "Branch or transit number", 5, "00012"),
    ],
  },
  PE: {
    account: digits("account", "CCI", 20, "99934500012345670024", {
      hint: "20 digits, in your bank app.",
    }),
    id: {
      personal: code(
        "taxId",
        "DNI or foreigner's card",
        /^[A-Z0-9]{8,12}$/,
        "12345678",
        "A DNI has 8 digits.",
        taxId,
      ),
      business: digits("taxId", "RUC", 11, "20123456789", taxId),
    },
  },
  PY: {
    id: {
      personal: digits("taxId", "Cédula", [5, 8], "1.234.567", taxId),
      business: digits("taxId", "RUC", [6, 9], "80012345-6", taxId),
    },
  },
  UY: {
    id: {
      personal: digits("taxId", "Cédula", [7, 8], "1.234.567-8", taxId),
      business: digits("taxId", "RUT", 12, "211234560012", taxId),
    },
  },
  VE: {
    account: account(20, "0102 0000 00 0000000000"),
    id: {
      personal: code(
        "taxId",
        "Cédula or RIF",
        /^[VEP]?\d{6,10}$/,
        "V-12345678",
        "This looks like V-12345678.",
        taxId,
      ),
      business: code(
        "taxId",
        "RIF",
        /^[JGC]?\d{8,10}$/,
        "J-12345678-9",
        "This looks like J-12345678-9.",
        taxId,
      ),
    },
    phone: "+58",
  },
  GY: { codes: [digits("branchCode", "Transit code", 8, "00000012")] },
  ...Object.fromEntries(
    "AG AI BB BS DM GD KN KY LC SX TC TT VC"
      .split(" ")
      .map((c) => [c, { codes: [TRANSIT] }]),
  ),

  // Asia and the Pacific
  IN: {
    codes: [
      code(
        "ifsc",
        "IFSC code",
        /^[A-Z]{4}0[A-Z0-9]{6}$/,
        "HDFC0001234",
        "An IFSC code is 11 characters, like HDFC0001234.",
        { hint: "On your cheque book, or in your bank app." },
      ),
    ],
    account: account([9, 18], "50100123456789"),
    swift: "none",
  },
  AU,
  CC: AU,
  CX: AU,
  NF: AU,
  NZ: {
    account: account([15, 16], "12-3456-0123456-000", {
      hint: "All four parts, bank to suffix.",
    }),
  },
  BD: {
    codes: [
      digits("routing", "Routing number", 9, "110000000", {
        hint: "On your cheque book.",
      }),
    ],
    phone: "+880",
  },
  CN: {
    codes: [
      digits("cnaps", "CNAPS code", 12, "102100099996", {
        optional: true,
        hint: "Your branch's 12-digit code (联行号).",
      }),
    ],
    phone: "+86",
  },
  HK: {
    codes: [
      digits("bankCode", "Bank code", 3, "004", { hint: "HSBC is 004." }),
    ],
    account: account([9, 12], "123-456789-001", {
      hint: "With the 3-digit branch code in front.",
    }),
  },
  ID: {
    codes: [digits("bankCode", "Bank code", 3, "014", { hint: "BCA is 014." })],
    phone: "+62",
  },
  JP: {
    codes: [
      words("branchName", "Branch name", { hint: "In Latin letters." }),
      digits("branchCode", "Branch code", 3, "001"),
      {
        name: "accountType",
        label: "Kind of account",
        options: [
          ["Ordinary (futsu)", "Ordinary (普通)"],
          ["Current (toza)", "Current (当座)"],
        ],
      },
    ],
    account: account([4, 8], "1234567"),
  },
  KR: {
    id: {
      personal: null,
      business: digits(
        "taxId",
        "Business registration number",
        10,
        "123-45-67890",
        taxId,
      ),
    },
    phone: "+82",
  },
  LK: {
    codes: [
      digits("bankCode", "Bank code", 4, "7010"),
      digits("branchCode", "Branch code", 3, "001"),
    ],
  },
  NP: {
    codes: [BRANCH],
    id: {
      personal: digits("taxId", "PAN", 9, "123456789", {
        optional: true,
        hint: "Banks ask for it on income from online work.",
      }),
      business: digits("taxId", "PAN", 9, "123456789", taxId),
    },
  },
  PK: {
    id: {
      personal: code(
        "taxId",
        "CNIC or passport",
        /^(\d{13}|[A-Z]{1,2}\d{6,8})$/,
        "35202-1234567-1",
        "A CNIC has 13 digits.",
        taxId,
      ),
      business: digits("taxId", "NTN", [7, 8], "1234567-8", taxId),
    },
    phone: "+92",
  },
  VN: { codes: [words("branchName", "Branch and city")] },
  KH: { codes: [BRANCH], phone: "+855" },
  MY: { phone: "+60" },
  TW: { codes: [BRANCH], phone: "+886" },
  MM: { codes: [BRANCH], note: REFUSED },
  SG: {},
  TH: {},
  PH: {},

  // Around Russia and Central Asia
  AZ: {
    codes: [
      digits("bankCode", "Bank code", 6, "500001", {
        optional: true,
        hint: "6 digits, from your bank.",
      }),
    ],
    id: {
      personal: null,
      business: digits("taxId", "VÖEN", 10, "1234567891", taxId),
    },
  },
  BY: { note: REFUSED },
  KG: {
    codes: [digits("bankCode", "BIK code", 6, "109001")],
    account: account(16, "1234567890123456"),
  },
  KZ: {
    id: {
      personal: digits("taxId", "IIN", 12, "900101300123", taxId),
      business: digits("taxId", "BIN", 12, "120340012345", taxId),
    },
  },
  MD: { phone: "+373" },
  RU: {
    codes: [
      digits("bankCode", "BIK", 9, "044525225"),
      digits(
        "correspondent",
        "Correspondent account",
        20,
        "30101810400000000225",
      ),
    ],
    account: account(20, "40817810099910004312"),
    id: {
      personal: digits("taxId", "INN", 12, "500100732259", taxId),
      business: digits("taxId", "INN", 10, "7707083893", taxId),
    },
    note: REFUSED,
  },
  TJ: {
    codes: [digits("bankCode", "MFO code", 9, "350101626")],
    account: account(20, "20202972000000000001"),
    id: {
      personal: digits("taxId", "INN", 9, "123456789", taxId),
      business: digits("taxId", "INN", 9, "123456789", taxId),
    },
  },
  UA: {
    id: {
      personal: digits("taxId", "Tax number (RNOKPP)", 10, "1234567890", taxId),
      business: digits("taxId", "EDRPOU", 8, "12345678", taxId),
    },
  },
  UZ: {
    codes: [digits("bankCode", "MFO code", 5, "00014")],
    account: account(20, "20208000100000000001"),
    id: {
      personal: code(
        "taxId",
        "PINFL or tax number",
        /^(\d{9}|\d{14})$/,
        "12345678901234",
        "A PINFL has 14 digits, a tax number 9.",
        taxId,
      ),
      business: digits("taxId", "Tax number (INN)", 9, "123456789", taxId),
    },
  },
  SY: { codes: [BRANCH], note: REFUSED },

  // Africa
  ...Object.fromEntries(
    "BF BJ CI ML NE SN TG".split(" ").map((c) => [c, UEMOA]),
  ),
  ...Object.fromEntries("CF CG CM GA GQ TD".split(" ").map((c) => [c, CEMAC])),
  CM: { ...CEMAC, phone: "+237" },
  NE: { ...UEMOA, phone: "+227" },
  TG: { ...UEMOA, phone: "+228" },
  AO: {
    account: rib(
      "Account number (21 digits)",
      21,
      25,
      "0000 0000 00000000000 00",
    ),
  },
  CV: { account: rib("NIB", 21, 25, "0000 0000 00000000000 00") },
  GW: { account: rib("RIB", 24, 25, "GW000 00000 000000000000 00") },
  KM: { account: rib("RIB", 23, 27, "00000 00000 00000000000 00") },
  MG: { account: rib("RIB", 23, 27, "00000 00000 00000000000 00") },
  MZ: {
    account: rib("NIB", 21, 25, "0000 0000 00000000000 00"),
    id: {
      personal: digits("taxId", "NUIT", 9, "123456789", {
        optional: true,
        hint: "Banks often ask for it.",
      }),
      business: digits("taxId", "NUIT", 9, "123456789", taxId),
    },
  },
  MA: { account: rib("RIB", 24, 28, "000 000 0000000000000000 00") },
  DZ: { account: rib("RIB or RIP", 20, 26, "000 00000 0000000000 00") },
  GM: { account: account(18, "000 000 000000000 000") },
  GN: {
    account: code(
      "account",
      "RIB",
      /^[A-Z0-9]{18}$/,
      "000 000 0000000000 00",
      "This should be 18 characters.",
    ),
  },
  ET: { codes: [words("branchName", "Branch name")] },
  ER: { codes: [words("branchName", "Branch name")] },
  LY: { codes: [words("branchName", "Branch name")] },
  GH: {
    codes: [
      digits("branchCode", "Sort code", 6, "040100", {
        optional: true,
        hint: "6 digits, on your cheque book.",
      }),
    ],
    note: "Use a street address below. Banks in Ghana don't accept a PO box.",
  },
  KE: {
    codes: [
      digits("branchCode", "Bank and branch code", 5, "01-100", {
        hint: "2 digits for the bank, 3 for the branch.",
      }),
    ],
  },
  NG: {
    codes: [
      digits("branchCode", "Sort code", 9, "011151003", { optional: true }),
    ],
    account: digits("account", "Account number (NUBAN)", 10, "0123456789"),
    note: "Money from abroad usually comes in dollars, so a domiciliary (USD) account is the safest choice.",
  },
  ZA: {
    codes: [
      digits("branchCode", "Branch code", 6, "250655", {
        optional: true,
        hint: "6 digits, from your bank.",
      }),
    ],
    phone: "+27",
    note: "Your bank may ask you to fill in a short form before it releases the money.",
  },
};

/** No bank we can use will send there. */
const CLOSED = new Set(["CU", "IR", "KP"]);

export function countryProblem(country: string): string | null {
  if (!COUNTRY_CODES.includes(country))
    return "Choose the country your bank is in.";
  return CLOSED.has(country)
    ? `We can't send money to ${countryName(country)}. Use an account in another country.`
    : null;
}

export const countryNote = (country: string) => RULES[country]?.note ?? null;

const swift = (country: string, optional?: boolean): BankField => ({
  name: "swift",
  label: "SWIFT / BIC code",
  example: `AAAA${country}22XXX`,
  hint: optional
    ? "If your bank has one. Smaller US banks often don't."
    : "8 or 11 characters, in your bank app.",
  ...(optional ? { optional: true } : {}),
  check: (v) => {
    if (!/^[A-Z0-9]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v))
      return "A SWIFT code is 8 or 11 characters, like DEUTDEFF.";
    const bank = v.slice(4, 6);
    return [country, UNDER[country], SWIFT_ALSO[country]].includes(bank)
      ? null
      : `This SWIFT code is for a bank in ${COUNTRY_CODES.includes(bank) ? countryName(bank) : "another country"}.`;
  },
});

/** Where an address is incomplete without one. */
const REGIONS: Record<string, string> = {
  AR: "Province",
  AU: "State",
  BR: "State",
  CA: "Province",
  CN: "Province",
  IN: "State",
  JP: "Prefecture",
  MX: "State",
  MY: "State",
  NG: "State",
  US: "State",
};

/** Everybody there has one. Elsewhere we ask, and take no for an answer. */
const POSTCODES = new Set(
  "AT AU BE BG BR CA CH CN CY CZ DE DK EE ES FI FR GB GR HR HU IN IT JP KR LT LU LV MX MY NL NO PL PT RO SE SG SI SK TH TR UA US".split(
    " ",
  ),
);

/** Everything one country's banks need, in the order the form asks it. */
export function bankFields(
  country: string,
  type: AccountType,
  /** Where they live, which need not be where they bank. */
  residence = country,
): { account: BankField[]; address: BankField[] } {
  const rule: Rule =
    RULES[country] ?? (usesIban(country) ? {} : { codes: [BRANCH] });
  const number =
    rule.account ?? (usesIban(country) ? iban(country) : plain(country));
  // A typo in these is caught by a check digit. Anywhere else, twice.
  const checked = usesIban(country) || country === "MX" || country === "AR";
  const id = rule.id?.[type];
  const region = REGIONS[residence];

  return {
    account: [
      words(
        "holder",
        type === "business"
          ? "Company name on the account"
          : "Name on the account",
        {
          hint: "In full, exactly as your bank has it.",
          wide: true,
          autoComplete: type === "business" ? "organization" : "name",
        },
      ),
      words("bankName", "Bank name"),
      ...(rule.swift === "none"
        ? []
        : [swift(country, rule.swift === "optional")]),
      ...(rule.codes ?? []),
      number,
      ...(checked
        ? []
        : [
            {
              name: "again",
              label: `${number.label.split(/ or | \(/)[0]} again`,
              example: number.example,
              numeric: number.numeric,
              wide: number.wide,
              check: (v: string, all: Record<string, string>) =>
                v === all.account ? null : "The two don't match.",
            } satisfies BankField,
          ]),
      ...(id ? [id] : []),
      ...(rule.phone
        ? [
            {
              name: "phone",
              label: "Phone",
              kind: "phone",
              example: `${rule.phone} …`,
              hint: "Your bank may call before it pays out.",
              autoComplete: "tel",
              check: (v: string) =>
                /^\+\d{7,15}$/.test(v)
                  ? null
                  : `Start with your country code, like ${rule.phone}.`,
            } satisfies BankField,
          ]
        : []),
    ],
    // Inside India (NEFT, IMPS) nobody asks for one.
    address:
      country === "IN"
        ? []
        : [
            { name: "residence", label: "Country", kind: "country" },
            ...(region
              ? [words("region", region, { autoComplete: "address-level1" })]
              : []),
            words("street", "Street and number", {
              wide: true,
              autoComplete: "address-line1",
            }),
            words("city", "City", { autoComplete: "address-level2" }),
            words("postcode", residence === "US" ? "ZIP code" : "Postcode", {
              autoComplete: "postal-code",
              ...(POSTCODES.has(residence) ? {} : { optional: true }),
            }),
          ],
  };
}

/** What is wrong with one field as typed, or null. */
export function fieldProblem(
  field: BankField,
  form: Record<string, string>,
): string | null {
  const value = clean(field, form[field.name]);
  if (!value) return field.optional ? null : "Fill this in.";
  if (field.kind === "country")
    return COUNTRY_CODES.includes(value) ? null : "Choose a country.";
  if (field.options)
    return field.options.some(([v]) => clean(field, v) === value)
      ? null
      : "Choose one.";
  // The other fields as they will be saved: "again" is compared with one.
  return (
    field.check?.(value, {
      account: compact(form.account ?? "").replace(/^IBAN/, ""),
    }) ?? null
  );
}

/** The typed form, checked. Errors are by field name. */
export function readBank(
  form: Record<string, string>,
  now: Date = new Date(),
): { bank: Bank } | { errors: Record<string, string> } {
  const { country = "" } = form;
  const problem = countryProblem(country);
  if (problem) return { errors: { country: problem } };
  const type = form.type === "business" ? "business" : "personal";
  const { account, address } = bankFields(
    country,
    type,
    form.residence || country,
  );
  const errors: Record<string, string> = {};
  const values: Record<string, string> = {};
  for (const field of [...account, ...address]) {
    const wrong = fieldProblem(field, form);
    if (wrong) errors[field.name] = wrong;
    const value = field.options
      ? (form[field.name] ?? "")
      : clean(field, form[field.name]);
    if (value && field.name !== "again") values[field.name] = value;
  }
  return Object.keys(errors).length > 0
    ? { errors }
    : { bank: { country, type, values, updatedAt: now.toISOString() } };
}

/** The saved details, named and spaced as that country's banks write them. */
export function bankRows(bank: Bank): [label: string, value: string][] {
  const { account, address } = bankFields(
    bank.country,
    bank.type,
    bank.values.residence,
  );
  return [...account, ...address].flatMap((field): [string, string][] => {
    const value = bank.values[field.name];
    if (!value) return [];
    return [
      [
        field.name === "residence" ? "Address country" : field.label,
        field.kind === "country"
          ? countryName(value)
          : field.kind || field.options
            ? value
            : spaced(field.example, value),
      ],
    ];
  });
}

/** Two regional-indicator letters. Windows draws them as the letters. */
export const flag = (code: string) =>
  String.fromCodePoint(...[...code].map((c) => c.charCodeAt(0) + 127397));

/** "•••• 3000": enough to recognise, not enough to use. */
export const maskAccount = (account: string) => `•••• ${account.slice(-4)}`;

/** ISO 3166-1, plus Kosovo. */
export const COUNTRY_CODES =
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(
    " ",
  );
