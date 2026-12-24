import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  organizationSubscription: { findFirst: vi.fn() },
  organization: { findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
import { assertOrganizationSubscriptionAccess, isOrganizationBillingOnly } from "./orgContext.mts";

const day = 86_400_000;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  vi.resetAllMocks();
  db.organization.findUnique.mockResolvedValue({
    createdAt: new Date(Date.now() - day), isNew: false, subscriptionEndsOn: null,
    plan: { code: "BASIC", trialDays: 30 },
  });
});
afterEach(() => vi.useRealTimers());
describe("subscription access", () => {
  it("keeps unpaid organizations in billing-only mode until activation", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "unpaid", trialEndsAt: null, currentEnd: null });
    await expect(isOrganizationBillingOnly("org")).resolves.toBe(true);
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "active", trialEndsAt: null, currentEnd: new Date(Date.now() + day) });
    await expect(isOrganizationBillingOnly("org")).resolves.toBe(false);
  });
  it("honors a cancelled trial until its end", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "cancelled", trialEndsAt: new Date(Date.now() + day), currentEnd: null });
    await expect(assertOrganizationSubscriptionAccess("org")).resolves.toBeUndefined();
  });
  it("allows pending payments for three days after the paid period", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "pending", trialEndsAt: null, currentEnd: new Date(Date.now() - 2 * day) });
    await expect(assertOrganizationSubscriptionAccess("org")).resolves.toBeUndefined();
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "pending", trialEndsAt: null, currentEnd: new Date(Date.now() - 3 * day) });
    await expect(assertOrganizationSubscriptionAccess("org")).rejects.toMatchObject({ statusCode: 403 });
  });
  it("blocks halted and expired trials without a remaining period", async () => {
    for (const status of ["halted", "cancelled", "expired", "trialing", "unpaid"]) {
      db.organizationSubscription.findFirst.mockResolvedValue({ status, trialEndsAt: new Date(Date.now() - day), currentEnd: new Date(Date.now() - day) });
      await expect(assertOrganizationSubscriptionAccess("org")).rejects.toMatchObject({ statusCode: 403 });
    }
  });
  it("blocks halted subscriptions even if a stale period end is in the future", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "halted", trialEndsAt: null, currentEnd: new Date(Date.now() + day) });
    await expect(assertOrganizationSubscriptionAccess("org")).rejects.toMatchObject({ statusCode: 403 });
  });
  it("allows platform-managed access with no end date", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "active", trialEndsAt: null, currentEnd: null, paymentMethod: "platform_managed" });
    await expect(assertOrganizationSubscriptionAccess("org")).resolves.toBeUndefined();
  });
  it("requires a verified end date for paid subscriptions", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ status: "active", trialEndsAt: null, currentEnd: null, paymentMethod: "card" });
    await expect(assertOrganizationSubscriptionAccess("org")).rejects.toMatchObject({ statusCode: 403 });
  });
});
