import { describe, expect, it } from "vitest";
import { money } from "@/app/docs/(gallery)/pricing/tiers";

// Dodo sends ISO minor units; Intl's CLDR digits must not decide the divisor.
describe("money", () => {
  it("reads IDR in cents whatever ICU says", () => {
    expect(money(174900000, "IDR")).toBe("Rp\u00a01,749,000");
    expect(money(124738680, "IDR")).toBe("Rp\u00a01,247,386.80");
  });
  it("keeps zero-decimal currencies whole", () => {
    expect(money(2549000, "VND")).toBe("₫2,549,000");
  });
});
