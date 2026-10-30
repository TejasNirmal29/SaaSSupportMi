import { describe, expect, it } from "vitest";
import { amountToRazorpaySubunits, calculateProratedUpgradeAmount } from "./billingMath.mts";

describe("Razorpay billing math", () => {
  it("uses minor currency units and keeps JPY whole", () => {
    expect(amountToRazorpaySubunits(999.5, "INR")).toBe(99950);
    expect(amountToRazorpaySubunits(1200, "JPY")).toBe(1200);
  });

  it("prorates only the remaining share of an upgrade", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 200,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
    })).toBe(50);
  });

  it("returns no proration when the billing period ended or the target is cheaper", () => {
    const input = {
      currentPrice: 200, targetPrice: 100,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"), currency: "INR",
      now: new Date("2026-01-16T00:00:00Z"),
    };
    expect(calculateProratedUpgradeAmount(input)).toBe(0);
    expect(calculateProratedUpgradeAmount({ ...input, now: new Date("2026-02-01T00:00:00Z"), targetPrice: 300 })).toBe(0);
  });
});
