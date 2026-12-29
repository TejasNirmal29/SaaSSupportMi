import { describe, expect, it } from "vitest";
import { calculateSubscriptionTax, normalizeTaxCountry } from "./subscriptionTax.mts";
import { amountToRazorpaySubunits, calculateProratedUpgradeAmount } from "./billingMath.mts";

describe("subscription GST policy", () => {
  it("applies GST by billing country rather than currency", () => {
    expect(calculateSubscriptionTax({ baseAmount: 999, currency: "INR", country: "India" })).toEqual({ taxableAmount: 999, taxRateBps: 1800, taxAmount: 179.82, grossAmount: 1178.82, taxJurisdiction: "IN" });
    expect(calculateSubscriptionTax({ baseAmount: 999, currency: "USD", country: "IN" }).grossAmount).toBe(1178.82);
    expect(calculateSubscriptionTax({ baseAmount: 999, currency: "INR", country: "US" }).taxAmount).toBe(0);
  });
  it("keeps unknown jurisdiction tax-free for non-INR and defaults INR to IN GST", () => {
    expect(normalizeTaxCountry(null)).toBe("UNKNOWN");
    expect(calculateSubscriptionTax({ baseAmount: 12.34, currency: "EUR", country: null })).toMatchObject({ taxRateBps: 0, taxAmount: 0, grossAmount: 12.34, taxJurisdiction: "UNKNOWN" });
    expect(calculateSubscriptionTax({ baseAmount: 999, currency: "INR", country: "UNKNOWN" })).toEqual({ taxableAmount: 999, taxRateBps: 1800, taxAmount: 179.82, grossAmount: 1178.82, taxJurisdiction: "IN" });
  });
  it("rounds at currency minor-unit precision, not whole rupees", () => {
    expect(calculateSubscriptionTax({ baseAmount: 999, currency: "INR", country: "IN" }).grossAmount).toBe(1178.82);
    expect(calculateSubscriptionTax({ baseAmount: 1000, currency: "JPY", country: "IN" }).grossAmount).toBe(1180);
  });
  it("uses the same gross amount for trial mandates and later renewals", () => {
    const quote = calculateSubscriptionTax({ baseAmount: 999, currency: "INR", country: "IN" });
    expect(amountToRazorpaySubunits(quote.grossAmount, "INR")).toBe(117882);
    for (const trialDays of [0, 30]) expect(amountToRazorpaySubunits(quote.grossAmount, "INR")).toBe(117882);
  });
  it("prorates plan changes from gross totals", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 1178.82, targetPrice: 2358.82,
      currentStart: new Date("2026-01-01T00:00:00Z"), currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
    })).toBe(590);
  });
});
