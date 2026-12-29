import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  plan: vi.fn(), price: vi.fn(), transaction: vi.fn(), lock: vi.fn(), org: vi.fn(),
  open: vi.fn(), current: vi.fn(), pending: vi.fn(), update: vi.fn(), create: vi.fn(),
  orgUpdate: vi.fn(), audit: vi.fn(), cancel: vi.fn(), quota: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: {
  plan: { findUnique: mocks.plan }, planPrice: { findUnique: mocks.price }, $transaction: mocks.transaction,
} }));
vi.mock("@/modules/orgPlan/billing.mts", () => ({
  cancelRazorpayForPlatformOverride: mocks.cancel, createRazorpayPlanPrice: vi.fn(), verifyRazorpayPlanPrice: vi.fn(),
}));
vi.mock("@/modules/orgPlan/planQuota.mts", () => ({ assertPlanQuota: mocks.quota }));
import platformService from "./service.mts";

const actor = { id: "admin", name: "Platform Admin" } as any;
const terms = { billingInterval: "yearly", currency: "INR", billingMode: "platform_managed" as const, forcePlanOverride: true };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.plan.mockResolvedValue({ id: "business", code: "BUSINESS", isActive: true, isPublic: true, monthlyPriceInr: 2499 });
  mocks.price.mockResolvedValue({ amount: 28488 });
  mocks.org.mockResolvedValue({ id: "org", billingCountry: "IN" });
  mocks.current.mockResolvedValue({ id: "old", planId: "basic", status: "active", currentEnd: new Date(Date.now() + 86400000),
    trialEndsAt: null, razorpaySubscriptionId: "sub_old" });
  mocks.pending.mockResolvedValue([]);
  mocks.transaction.mockImplementation(async callback => callback({
    $queryRaw: mocks.lock, organization: { findUnique: mocks.org, update: mocks.orgUpdate },
    plan: { findUniqueOrThrow: mocks.plan },
    organizationBillingOperation: { findFirst: mocks.open },
    organizationSubscription: { findFirst: mocks.current, findMany: mocks.pending, update: mocks.update, create: mocks.create },
    auditLog: { create: mocks.audit },
  }));
  vi.spyOn(platformService, "getOrganization").mockResolvedValue({ id: "org" } as any);
});

describe("platform plan override", () => {
  it("requires explicit force while access is active", async () => {
    await expect(platformService.assignPlan("org", "BUSINESS", null, actor, undefined, { ...terms, forcePlanOverride: false }))
      .rejects.toThrow("Force plan override");
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("cancels the old mandate, records the annual terms and audits the override", async () => {
    await platformService.assignPlan("org", "BUSINESS", "2028-01-01", actor, undefined, terms);
    expect(mocks.cancel).toHaveBeenCalledWith("sub_old");
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      planId: "business", billingInterval: "yearly", currency: "INR", price: 28488,
      status: "active", currentEnd: new Date("2028-01-01"), paymentMethod: "platform_managed",
    }) });
    expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
      detail: expect.objectContaining({ forcePlanOverride: true, previousPlanId: "basic" }),
    }) });
  });
  it("does not apply an override when provider cancellation fails", async () => {
    mocks.cancel.mockRejectedValue(new Error("Provider unavailable"));
    await expect(platformService.assignPlan("org", "BUSINESS", null, actor, undefined, terms)).rejects.toThrow("Provider unavailable");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("assigns unpaid terms without an end date and retires open checkouts on force", async () => {
    mocks.pending.mockResolvedValue([{ id: "pending", razorpaySubscriptionId: "sub_pending" }]);
    await platformService.assignPlan("org", "BUSINESS", null, actor, undefined, { ...terms, billingMode: "unpaid" });
    expect(mocks.cancel).toHaveBeenCalledWith("sub_pending");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "pending" }, data: expect.objectContaining({ paymentMethod: "platform_override_retired" }) });
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "unpaid", currentEnd: null }) });
  });
  it("cancels orphaned older active Razorpay mandates during force override", async () => {
    mocks.pending
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: "old", planId: "business", status: "authenticated", razorpaySubscriptionId: "sub_old" },
        { id: "older", planId: "basic", status: "active", razorpaySubscriptionId: "sub_older_active" },
      ]);
    await platformService.assignPlan("org", "CUSTOMIZE", "2028-01-01", actor, undefined, terms);
    expect(mocks.cancel).toHaveBeenCalledWith("sub_old");
    expect(mocks.cancel).toHaveBeenCalledWith("sub_older_active");
  });
});
