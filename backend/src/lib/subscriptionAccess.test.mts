import { describe, expect, it } from "vitest";
import { hasSubscriptionAccess } from "./subscriptionAccess.mts";

const now = new Date("2026-12-19T12:00:00Z");
const before = new Date(now.getTime() - 86_400_000);
const after = new Date(now.getTime() + 86_400_000);

describe("subscription access windows", () => {
  it("keeps cancelled and completed plans accessible until their paid period ends", () => {
    for (const status of ["active", "authenticated", "trialing", "cancelled", "completed"]) {
      expect(hasSubscriptionAccess({ status, currentEnd: after, trialEndsAt: null }, now)).toBe(true);
      expect(hasSubscriptionAccess({ status, currentEnd: before, trialEndsAt: null }, now)).toBe(false);
    }
  });
  it("handles trial, grace, indefinite managed access and unpaid accounts", () => {
    expect(hasSubscriptionAccess({ status: "cancelled", currentEnd: null, trialEndsAt: after }, now)).toBe(true);
    expect(hasSubscriptionAccess({ status: "pending", currentEnd: before, trialEndsAt: null }, now)).toBe(true);
    expect(hasSubscriptionAccess({ status: "active", currentEnd: null, trialEndsAt: null, paymentMethod: "platform_managed" }, now)).toBe(true);
    expect(hasSubscriptionAccess({ status: "active", currentEnd: null, trialEndsAt: null, paymentMethod: "card" }, now)).toBe(false);
    expect(hasSubscriptionAccess({ status: "unpaid", currentEnd: null, trialEndsAt: null }, now)).toBe(false);
    expect(hasSubscriptionAccess({ status: "expired", currentEnd: after, trialEndsAt: null }, now)).toBe(false);
  });
});
