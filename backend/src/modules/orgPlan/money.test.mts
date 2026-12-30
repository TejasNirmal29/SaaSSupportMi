import { describe, expect, it } from "vitest";
import { annualBasePrice, fromMinor, roundRatio, toMinor } from "./money.mts";
import { calculateSubscriptionTax } from "./subscriptionTax.mts";
import { calculateTrialUpgradeAmount } from "./billingMath.mts";

describe("billing minor units", () => {
  it("rounds decimal amounts without floating-point drift", () => {
    expect(toMinor(1.005, "INR")).toBe(101n);
    expect(toMinor("1e-2", "INR")).toBe(1n);
    expect(fromMinor(101n, "INR")).toBe(1.01);
    expect(roundRatio(5n, 2n)).toBe(3n);
    expect(() => toMinor(-1, "INR")).toThrow();
  });
  it("applies the annual discount before jurisdictional tax", () => {
    const annual = annualBasePrice(999.99, "INR");
    expect(annual).toBe(11399.89);
    expect(calculateSubscriptionTax({ baseAmount: annual, currency: "INR", country: "IN" }))
      .toMatchObject({ taxableAmount: annual, taxAmount: 2051.98, grossAmount: 13451.87 });
    expect(calculateSubscriptionTax({ baseAmount: annual, currency: "INR", country: null }).taxRateBps).toBe(1800);
  });
  it("supports zero-price custom plans and whole-unit JPY", () => {
    expect(calculateSubscriptionTax({ baseAmount: 0, currency: "INR", country: "IN" }).grossAmount).toBe(0);
    expect(annualBasePrice(100, "JPY")).toBe(1140);
  });
  it("prorates a trial using whole remaining days", () => {
    expect(calculateTrialUpgradeAmount({ targetPrice: 999, currency: "INR", targetInterval: "monthly",
      trialStart: new Date("2026-01-01T00:00:00Z"), trialEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z") })).toBe(499.5);
  });
});
