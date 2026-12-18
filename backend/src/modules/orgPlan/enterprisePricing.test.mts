import { describe, expect, it } from "vitest";
import { resolveEnterprisePricing } from "./enterprisePricing.mts";
import { calculateSubscriptionTax } from "./subscriptionTax.mts";

describe("Enterprise pricing", () => {
  it("calculates annual base from monthly and adds India GST afterward", () => {
    const quote = resolveEnterprisePricing({ amount: 1, monthlyBaseAmount: 10000, currency: "INR", billingInterval: "yearly" });
    expect(quote.amount).toBe(114000);
    expect(calculateSubscriptionTax({ baseAmount: quote.amount, currency: "INR", country: "IN" }))
      .toMatchObject({ taxableAmount: 114000, taxAmount: 20520, grossAmount: 134520 });
  });
  it("preserves monthly quotes and rejects yearly quotes without a monthly base", () => {
    expect(resolveEnterprisePricing({ amount: 999.99, currency: "INR", billingInterval: "monthly" }).amount).toBe(999.99);
    expect(() => resolveEnterprisePricing({ amount: 1000, currency: "INR", billingInterval: "yearly" })).toThrow("monthly base price");
  });
});
