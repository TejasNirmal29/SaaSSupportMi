import { describe, expect, it } from "vitest";
import { resolveProvisioningTerms } from "./provisioning.mts";

const now = new Date("2026-12-19T12:00:00Z");
const base = { plan: { code: "BUSINESS", isActive: true, isPublic: true, monthlyPriceInr: 2499 },
  price: { amount: 28488 }, currency: "INR", billingInterval: "yearly", now };

describe("platform provisioning terms", () => {
  it("keeps the selected annual price and defaults paid organizations to unpaid", () => {
    expect(resolveProvisioningTerms(base)).toEqual({ amount: 28488, billingMode: "unpaid", end: null });
  });
  it("defaults a free custom organization to one year on creation", () => {
    expect(resolveProvisioningTerms({ ...base, plan: { code: "CUSTOMIZE", isActive: true, isPublic: false, monthlyPriceInr: 0 },
      price: null, defaultFreeYear: true })).toEqual({
      amount: 0, billingMode: "platform_managed", end: new Date("2027-12-19T12:00:00Z"),
    });
  });
  it("supports a future manual end or indefinite platform management", () => {
    expect(resolveProvisioningTerms({ ...base, billingMode: "platform_managed" }).end).toBeNull();
    expect(resolveProvisioningTerms({ ...base, billingMode: "platform_managed", endsOn: "2028-01-01" }).end)
      .toEqual(new Date("2028-01-01"));
    expect(() => resolveProvisioningTerms({ ...base, billingMode: "platform_managed", endsOn: "2020-01-01" })).toThrow();
  });
  it("rejects unpaid private, free, unpriced or inactive plans", () => {
    expect(() => resolveProvisioningTerms({ ...base, plan: { ...base.plan, isPublic: false } })).toThrow();
    expect(() => resolveProvisioningTerms({ ...base, price: { amount: 0 }, billingMode: "unpaid" })).toThrow();
    expect(() => resolveProvisioningTerms({ ...base, price: null })).toThrow();
    expect(() => resolveProvisioningTerms({ ...base, plan: { ...base.plan, isActive: false } })).toThrow();
  });
  it("uses the selected price for a foreign currency even when the legacy INR field is zero", () => {
    expect(resolveProvisioningTerms({ ...base, plan: { ...base.plan, monthlyPriceInr: 0 },
      currency: "USD", price: { amount: 100 } })).toEqual({ amount: 100, billingMode: "unpaid", end: null });
    expect(() => resolveProvisioningTerms({ ...base, plan: { ...base.plan, code: "ENT_OLD", monthlyPriceInr: 0 },
      price: null })).toThrow();
  });
});
