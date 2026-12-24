import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  organizationBillingOperation: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  organizationSubscription: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn(), create: vi.fn() },
  organization: { update: vi.fn(), findUnique: vi.fn() }, organizationSubscriptionCharge: { upsert: vi.fn() },
  plan: { findUniqueOrThrow: vi.fn() }, user: { count: vi.fn() }, branch: { count: vi.fn() }, customer: { count: vi.fn() },
  $transaction: vi.fn(), $executeRaw: vi.fn(), $queryRaw: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
import { verifyImmediatePlanUpgrade } from "./billing.mts";

const start = new Date(Date.now() + 15 * 86_400_000);
const operation = {
  id: "op_1", organizationId: "org_1", operation: "upgrade_now", status: "pending",
  sourceSubscriptionId: "trial_org", targetPlanId: "business", razorpayPlanId: "plan_2",
  razorpaySubscriptionId: "sub_new", razorpayOrderId: null, currency: "INR", billingInterval: "monthly",
  amount: 100, taxableAmount: 100, taxAmount: 0, taxRateBps: 0, taxJurisdiction: "US", grossAmount: 100,
  startAt: start, targetPlan: { name: "Business" }, metadata: {
    singleCheckoutUpgrade: true, isFreeTrial: true, targetPrice: 200, targetTaxableAmount: 200,
    targetTaxRateBps: 0, targetTaxAmount: 0, targetGrossAmount: 200,
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  db.organizationBillingOperation.findFirst.mockImplementation(async ({ where }) => where.operation === "renewal" ? null : operation);
  db.organizationBillingOperation.findUnique.mockResolvedValue(operation);
  db.organizationSubscription.findUnique.mockImplementation(async ({ where }) =>
    where.razorpaySubscriptionId === "trial_org" ? { id: "trial", organizationId: "org_1", razorpaySubscriptionId: "trial_org" } : null);
  db.organizationSubscription.findUniqueOrThrow.mockResolvedValue({ id: "new" });
  db.plan.findUniqueOrThrow.mockResolvedValue({ maxAgents: null, maxOrgAdmins: null, maxBranches: null, maxContacts: null, maxTicketsMonth: null, storageMb: null });
  db.organization.findUnique.mockResolvedValue({ storageUsedBytes: 0n, ticketCountMonth: 0, monthKey: 0 });
  db.user.count.mockResolvedValue(0); db.branch.count.mockResolvedValue(0); db.customer.count.mockResolvedValue(0);
  db.$transaction.mockImplementation(async (callback) => callback(db));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = String(url);
    const body = path.endsWith("/subscriptions/sub_new") ? {
      id: "sub_new", plan_id: "plan_2", status: "authenticated", start_at: Math.floor(start.getTime() / 1000),
      notes: { supportmi_operation_id: "op_1", supportmi_organization_id: "org_1", supportmi_plan_id: "business" },
    } : path.endsWith("/payments/pay_1") ? { id: "pay_1", subscription_id: "sub_new", status: "captured", amount: 10000, currency: "INR" }
      : null;
    if (!body) throw new Error(`Unexpected request ${path}`);
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("subscription upfront checkout", () => {
  it("activates only after verifying the signed mandate and captured upfront charge", async () => {
    const signature = createHmac("sha256", "test-secret").update("pay_1|sub_new").digest("hex");
    const result = await verifyImmediatePlanUpgrade({ organizationId: "org_1", operationId: "op_1",
      subscriptionId: "sub_new", subscriptionPaymentId: "pay_1", subscriptionSignature: signature });
    expect(result).toMatchObject({ status: "completed", amountPaid: 100 });
    expect(db.organization.update).toHaveBeenCalledWith({ where: { id: "org_1" }, data: { planId: "business", isNew: false } });
    expect(db.organizationSubscriptionCharge.upsert).toHaveBeenCalled();
  });

  it("rejects a forged mandate before contacting the provider", async () => {
    await expect(verifyImmediatePlanUpgrade({ organizationId: "org_1", operationId: "op_1",
      subscriptionId: "sub_new", subscriptionPaymentId: "pay_1", subscriptionSignature: "0".repeat(64) })).rejects.toThrow("could not verify");
    expect(fetch).not.toHaveBeenCalled();
  });
});
