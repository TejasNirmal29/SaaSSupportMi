import { describe, expect, it } from "vitest";
import { hasPlatformPlanPrice, isPlatformCustomPlan, platformPlanOptions, platformProvisioningOptions, platformPeriodOptions } from "./platformPlanPricing";

const business = { code: "BUSINESS", name: "Business", isActive: true, isPublic: true, monthlyPriceInr: 2499,
  prices: [{ currency: "INR", billingInterval: "monthly", amount: 2499 },
    { currency: "INR", billingInterval: "yearly", amount: "28488.60" }] };
const legacy = { code: "ENT_E4A1", name: "Enterprise-Cedarpoint", isPublic: false, monthlyPriceInr: 0, prices: [] };
const custom = { code: "CUSTOMIZE", name: "Customize", isPublic: false, prices: [] };

describe("platform plan pricing", () => {
  it("shows prices and durations for provisioning", () => {
    expect(platformProvisioningOptions([business, custom], "INR")[0].priceDescription)
      .toContain("Monthly ₹2,499.00 · Yearly ₹28,488.60");
    expect(platformPeriodOptions(business, "INR").map(p => p.label))
      .toEqual(["Monthly · 1 month · ₹2,499.00", "Yearly · 12 months · ₹28,488.60"]);
  });
  it("shows both real prices and preserves annual decimals", () => {
    const [option] = platformPlanOptions([business], { currency: "INR", interval: "yearly" });
    expect(option.label).toContain("2,499.00 / month");
    expect(option.label).toContain("28,488.60 / year");
    expect(option.disabled).toBe(false);
  });
  it("hides historical private offers except the current assignment", () => {
    expect(platformPlanOptions([business, legacy, custom]).map(p => p.value)).toEqual(["BUSINESS", "CUSTOMIZE"]);
    expect(platformPlanOptions([legacy], { currentCode: legacy.code })[0].disabled).toBe(true);
    expect(isPlatformCustomPlan(legacy)).toBe(false);
  });
  it("uses currency and interval mappings rather than the legacy INR field", () => {
    const foreign = { ...business, monthlyPriceInr: 0, prices: [{ currency: "USD", billingInterval: "yearly", amount: 100 }] };
    expect(hasPlatformPlanPrice(foreign, "USD", "yearly")).toBe(true);
    expect(platformPlanOptions([foreign], { currency: "USD", interval: "monthly" })[0].disabled).toBe(true);
    expect(hasPlatformPlanPrice(custom, "INR", "yearly")).toBe(true);
  });
});
