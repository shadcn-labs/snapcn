import { describe, expect, it } from "vitest";
import {
  type AccountType,
  bankFields,
  bankRows,
  COUNTRY_CODES,
  clean,
  countryProblem,
  isIban,
  maskAccount,
  readBank,
  usesIban,
} from "../bank";

/** Money is sent to these numbers by hand, and comes back weeks later if wrong. */

const PERSON = {
  holder: "Ana  Souza ",
  bankName: "Commerzbank",
  residence: "DE",
  street: "Hauptstr. 1",
  city: "Berlin",
  region: "Berlin",
  postcode: "10115",
  branchName: "Main",
};

/** A form filled with each field's own example. */
function example(country: string, type: AccountType) {
  const form: Record<string, string> = { ...PERSON, country, type };
  const { account } = bankFields(country, type);
  for (const field of account) {
    if (field.options) form[field.name] = field.options[0][0];
    else if (field.kind === "phone") form.phone = "+49 30 1234567";
    else if (field.kind !== "text") form[field.name] = field.example ?? "";
  }
  return form;
}

const errors = (form: Record<string, string>) => {
  const read = readBank(form);
  return "errors" in read ? read.errors : {};
};

const OPEN = COUNTRY_CODES.filter((c) => !countryProblem(c));
const TYPES = ["personal", "business"] as const;

describe("every country", () => {
  it("accepts its own examples, and says back everything it asked", () => {
    expect(OPEN.length).toBeGreaterThan(230);
    for (const country of OPEN)
      for (const type of TYPES) {
        const form = example(country, type);
        const read = readBank(form);
        expect(read, `${country} ${type}`).toHaveProperty("bank");
        if (!("bank" in read)) continue;
        const { account, address } = bankFields(country, type, "DE");
        const asked = [...account, ...address].filter(
          (f) => f.name !== "again",
        );
        expect(bankRows(read.bank), country).toHaveLength(asked.length);
        // Two rows of one name could not be told apart on a transfer.
        const labels = bankRows(read.bank).map(([label]) => label);
        expect(new Set(labels).size, `${country}: ${labels}`).toBe(
          labels.length,
        );
      }
  });

  it("asks all of them for enough to send a transfer", () => {
    for (const country of OPEN) {
      const { account, address } = bankFields(country, "personal");
      const names = [...account, ...address].map((f) => f.name);
      expect(names, country).toEqual(
        expect.arrayContaining(["holder", "bankName", "account"]),
      );
      if (country === "IN") continue;
      expect(names, country).toEqual(
        expect.arrayContaining(["swift", "residence", "street", "city"]),
      );
    }
  });

  it("refuses an empty form field by field", () => {
    for (const country of OPEN) {
      const { account, address } = bankFields(country, "personal");
      const required = [...account, ...address].filter((f) => !f.optional);
      expect(Object.keys(errors({ country })).sort(), country).toEqual(
        required.map((f) => f.name).sort(),
      );
    }
  });
});

describe("account numbers", () => {
  const de = {
    ...example("DE", "personal"),
    account: "de89 3704 0044 0532 0130 00",
    swift: "cobadeff",
  };

  it("takes a pasted IBAN and stores it clean", () => {
    const now = new Date("2026-12-23T00:00:00Z");
    expect(readBank({ ...de, extra: "x" }, now)).toEqual({
      bank: {
        country: "DE",
        type: "personal",
        values: {
          holder: "Ana Souza",
          bankName: "Commerzbank",
          account: "DE89370400440532013000",
          swift: "COBADEFF",
          residence: "DE",
          street: "Hauptstr. 1",
          city: "Berlin",
          postcode: "10115",
        },
        updatedAt: now.toISOString(),
      },
    });
    expect(
      errors({ ...de, account: "IBAN: DE89-3704-0044-0532-0130-00" }),
    ).toEqual({});
  });

  it("says what is wrong with one", () => {
    const account = (value: string, country = "DE") =>
      errors({ ...de, country, account: value, swift: `AAAA${country}22` })
        .account;
    expect(account("DE89370400440532013001")).toContain("typo");
    expect(account("DE8937040044053201300")).toContain("You have 21");
    expect(account("0532013000")).toContain("start with DE");
    // Revolut, Wise: living in one country, banking in another.
    expect(account("LT121000011101001000")).toContain("Lithuania");
    expect(account("DE89370400440532013000", "US")).toBeTruthy();
    expect(account("DE89370400440532013000", "TH")).toContain("Germany");
  });

  it("knows Jersey banks under GB and Réunion under FR", () => {
    expect(
      errors({
        ...example("JE", "personal"),
        account: "GB82WEST12345698765432",
      }),
    ).toEqual({});
    expect(usesIban("RE")).toBe(true);
    expect(
      errors({
        ...example("RE", "personal"),
        account: "FR1420041010050500013M02606",
      }),
    ).toEqual({});
  });

  it("checks the check digits that exist", () => {
    const of =
      (country: string, name: string, type: AccountType = "personal") =>
      (value: string) =>
        errors({ ...example(country, type), [name]: value })[name];
    const cases: [(v: string) => string | undefined, string, string][] = [
      [of("US", "routing"), "021000021", "021000022"],
      [of("MX", "account"), "032180000118359719", "032180000118359718"],
      [of("AR", "account"), "0110000600000000000000", "0110000500000000000000"],
      [of("AR", "taxId"), "20-12345678-6", "20-12345678-5"],
      [of("BR", "taxId"), "529.982.247-25", "529.982.247-26"],
      [of("BR", "taxId"), "111.444.777-35", "111.111.111-11"],
      [
        of("BR", "taxId", "business"),
        "11.222.333/0001-81",
        "11.222.333/0001-82",
      ],
      // Receita Federal's own example of the new CNPJ, with letters.
      [
        of("BR", "taxId", "business"),
        "12.ABC.345/01DE-35",
        "12.ABC.345/01DE-36",
      ],
      [of("CL", "taxId"), "12.345.678-5", "12.345.678-K"],
      [of("IN", "ifsc"), "SBIN0000300", "SBIN1000300"],
      [of("AU", "bsb"), "062-000", "62-000"],
      [of("NG", "account"), "0123456789", "123456789"],
    ];
    for (const [check, good, bad] of cases) {
      expect(check(good), good).toBeUndefined();
      expect(check(bad), bad).toBeTruthy();
    }
  });

  it("asks twice only where a typo would go unnoticed", () => {
    const twice = (c: string) =>
      bankFields(c, "personal").account.some((f) => f.name === "again");
    expect(["DE", "BR", "MX", "AR"].filter(twice)).toEqual([]);
    expect(["US", "IN", "JP", "NG", "SN"].filter((c) => !twice(c))).toEqual([]);
    const us = example("US", "personal");
    expect(errors({ ...us, again: "000123456788" }).again).toContain("match");
  });

  it("takes the old number or the IBAN where both are in use", () => {
    const om = example("OM", "personal");
    const iban = "OM810180000001299123456";
    expect(isIban(iban)).toBe(true);
    expect(errors({ ...om, account: iban, again: iban })).toEqual({});
    const wrong = "OM810180000001299123457";
    expect(errors({ ...om, account: wrong, again: wrong }).account).toContain(
      "typo",
    );
  });
});

describe("the rest of the form", () => {
  it("holds a SWIFT code to the bank's country", () => {
    const swift = (country: string, value: string) =>
      errors({ ...example(country, "personal"), swift: value }).swift;
    expect(swift("FR", "BNPAFRPPXXX")).toBeUndefined();
    expect(swift("FR", "DEUTDEFF")).toContain("Germany");
    expect(swift("FR", "HDFC0001234")).toContain("8 or 11");
    // Monaco's banks are often a French bank's branch.
    expect(swift("MC", "CMCIFR2A")).toBeUndefined();
    // Small US banks have none.
    expect(swift("US", "")).toBeUndefined();
  });

  it("wants names a transfer can carry", () => {
    const holder = (value: string) =>
      errors({ ...example("JP", "personal"), holder: value }).holder;
    for (const ok of [
      "José Müller-Łódź",
      "O’Brien & Sons, Ltd.",
      "Nguyễn Văn A",
    ])
      expect(holder(ok), ok).toBeUndefined();
    for (const bad of ["山田太郎", "Иван Петров", "محمد"])
      expect(holder(bad), bad).toContain("Latin");
  });

  it("reads digits from Arabic and full-width keyboards", () => {
    const [field] = bankFields("AU", "personal").account.filter(
      (f) => f.name === "bsb",
    );
    expect(clean(field, "٠٦٢-٠٠٠")).toBe("062000");
    expect(clean(field, "０６２０００")).toBe("062000");
  });

  it("wants a phone number with its country code", () => {
    const phone = (value: string) =>
      errors({ ...example("BR", "personal"), phone: value }).phone;
    expect(phone("+55 (11) 91234-5678")).toBeUndefined();
    expect(phone("0055 11 91234 5678")).toBeUndefined();
    expect(phone("11 91234 5678")).toContain("+55");
  });

  it("will not take a country no bank sends to", () => {
    for (const country of ["KP", "IR", "CU"])
      expect(errors({ country }).country).toContain("can't send");
    expect(errors({}).country).toContain("Choose");
    expect(errors({ country: "ZZ" }).country).toContain("Choose");
  });
});

it("asks for the address of where they live, not where they bank", () => {
  const labels = (residence: string) =>
    bankFields("DE", "personal", residence).address.map((f) => f.label);
  expect(labels("US")).toEqual(expect.arrayContaining(["ZIP code", "State"]));
  expect(labels("DE")).not.toContain("State");
  const nomad = { ...example("LT", "personal"), residence: "US", region: "" };
  expect(errors(nomad)).toHaveProperty("region");
});

it("spaces a number the way that country writes it", () => {
  const rows = (country: string) => {
    const read = readBank(example(country, "personal"));
    return "bank" in read ? Object.fromEntries(bankRows(read.bank)) : {};
  };
  expect(rows("AU").BSB).toBe("062-000");
  expect(rows("BR").CPF).toBe("111.444.777-35");
  expect(rows("DE").IBAN).toMatch(/^DE\d\d \d{4} /);
  expect(maskAccount("DE89370400440532013000")).toBe("•••• 3000");
});
