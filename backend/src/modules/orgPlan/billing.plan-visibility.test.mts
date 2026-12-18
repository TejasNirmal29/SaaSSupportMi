import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  organizationSubscription: { findFirst: vi.fn() },
  organization: { findUnique: vi.fn() },
  plan: { findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
import { startOrganizationCheckout, startOrganizationPlanChange } from "./billing.mts";

const business = { id: "business", sortOrder: 2 };
const basic = { id: "basic", sortOrder: 1 };
const current = { id: "subrow", planId: "business", plan: business, status: "active",
  currentEnd: new Date(Date.now() + 86400000), trialEndsAt: null, paymentMethod: "card",
  currency: "INR", billingInterval: "yearly" };

beforeEach(() => {
  vi.resetAllMocks();
  db.organizationSubscription.findFirst.mockResolvedValue(current);
  db.organization.findUnique.mockResolvedValue({ id: "org" });
  db.plan.findFirst.mockResolvedValue(basic);
});

describe("plan selection policy", () => {
  it("rejects a lower plan during paid access, including renewal scheduling", async () => {
    await expect(startOrganizationPlanChange("org", "user", "BASIC", "INR", "monthly", "renewal"))
      .rejects.toThrow("Lower plans become available");
  });
  it("requires a fresh checkout after the access period ends", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ ...current, currentEnd: new Date(Date.now() - 86400000) });
    await expect(startOrganizationPlanChange("org", "user", "BASIC", "INR", "monthly", "renewal"))
      .rejects.toThrow("Start a new checkout");
  });
  it("keeps a platform-assigned unpaid organization on its assigned terms", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({ ...current, status: "unpaid", paymentMethod: "platform_managed" });
    await expect(startOrganizationCheckout("org", "user", "BASIC", "INR", "monthly"))
      .rejects.toThrow("Subscribe to the plan and billing period assigned");
  });
});
