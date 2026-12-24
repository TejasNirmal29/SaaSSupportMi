import { describe, expect, it } from "vitest";
import { addBillingInterval, amountToRazorpaySubunits, calculateProratedUpgradeAmount } from "./billingMath.mts";

describe("Razorpay billing math", () => {
  it.each([
    ["monthly", 999, 2499, 750],
    ["monthly", 999, 4999, 2000],
    ["monthly", 2499, 4999, 1250],
    ["yearly", 11388.6, 28488.6, 8550],
    ["yearly", 11388.6, 56988.6, 22800],
    ["yearly", 28488.6, 56988.6, 14250],
  ] as const)("prorates %s upgrade from %s to %s at half period", (interval, currentPrice, targetPrice, expected) => {
    expect(calculateProratedUpgradeAmount({
      currentPrice, targetPrice, currentInterval: interval, targetInterval: interval,
      currentStart: new Date("2026-01-01T00:00:00Z"), currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
    })).toBe(expected);
  });
  it("derives the next annual renewal boundary from a future subscription start", () => {
    expect(addBillingInterval(new Date("2026-12-01T00:00:00Z"), "yearly").toISOString()).toBe("2027-12-01T00:00:00.000Z");
  });

  it("clamps monthly renewal dates to the last day of shorter months", () => {
    expect(addBillingInterval(new Date("2027-01-31T00:00:00Z"), "monthly").toISOString()).toBe("2027-02-28T00:00:00.000Z");
  });

  it("credits the actual February paid period when moving to annual billing", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 280, targetPrice: 7300, currentInterval: "monthly", targetInterval: "yearly",
      currentStart: new Date("2026-02-01T00:00:00Z"), currentEnd: new Date("2026-03-01T00:00:00Z"),
      now: new Date("2026-02-15T00:00:00Z"), currency: "INR",
    })).toBe(140);
  });
  it("uses minor currency units and keeps JPY whole", () => {
    expect(amountToRazorpaySubunits(999.5, "INR")).toBe(99950);
    expect(amountToRazorpaySubunits(1200, "JPY")).toBe(1200);
  });

  it("rejects zero and sub-minor-unit charges", () => {
    expect(() => amountToRazorpaySubunits(0, "INR")).toThrow(RangeError);
    expect(() => amountToRazorpaySubunits(0.004, "INR")).toThrow(RangeError);
  });

  it("prorates only the remaining share of an upgrade", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 200,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
    })).toBe(50);
  });

  it("counts a partial remaining day once", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 200,
      currentStart: new Date("2026-01-01T00:00:00Z"), currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-30T18:00:00Z"), currency: "INR",
    })).toBe(3.33);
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

  it("compares daily rates for cross-interval upgrades using a 30-day month and 365-day year", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 1500,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
      currentInterval: "monthly", targetInterval: "yearly",
    })).toBe(11.64);
  });

  it("charges a free-trial upgrade without applying a source-plan credit", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 0, targetPrice: 200,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-16T00:00:00Z"), currency: "INR",
    })).toBe(100);
  });

  it("rejects missing or reversed period boundaries instead of guessing", () => {
    expect(() => calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 200,
      currentStart: new Date(Number.NaN), currentEnd: new Date("2026-01-31T00:00:00Z"), currency: "INR",
    })).toThrow(RangeError);
    expect(() => calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 200,
      currentStart: new Date("2026-02-01T00:00:00Z"), currentEnd: new Date("2026-01-31T00:00:00Z"), currency: "INR",
    })).toThrow(RangeError);
  });

  it("rounds a near-zero charge to a safe zero proration", () => {
    expect(calculateProratedUpgradeAmount({
      currentPrice: 100, targetPrice: 100.001,
      currentStart: new Date("2026-01-01T00:00:00Z"),
      currentEnd: new Date("2026-01-31T00:00:00Z"),
      now: new Date("2026-01-02T00:00:00Z"), currency: "INR",
    })).toBe(0);
  });
});
