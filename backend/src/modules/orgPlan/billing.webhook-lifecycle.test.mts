import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $transaction: vi.fn(), $executeRaw: vi.fn(), $queryRaw: vi.fn(),
  razorpayWebhookEvent: { findUnique: vi.fn(), create: vi.fn() },
  organizationBillingOperation: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), upsert: vi.fn() },
  organizationSubscription: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  organizationSubscriptionCharge: { create: vi.fn() },
  organization: { update: vi.fn(), findUnique: vi.fn() },
  plan: { findUniqueOrThrow: vi.fn() }, user: { count: vi.fn(), findMany: vi.fn() },
  subscriptionEmailOutbox: { upsert: vi.fn() },
  notification: { createMany: vi.fn() },
  branch: { count: vi.fn() }, customer: { count: vi.fn() },
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
import { handleRazorpayWebhook } from "./billing.mts";

const old = {
  id: "old-row", organizationId: "org", planId: "basic", razorpayPlanId: "plan_basic",
  razorpaySubscriptionId: "sub_old", status: "active", paymentMethod: "card",
  currency: "INR", billingInterval: "monthly", grossAmount: 118, taxableAmount: 100,
  taxAmount: 18, taxRateBps: 1800, taxJurisdiction: "IN", currentEnd: new Date(Date.now() + 86400000),
  trialEndsAt: null, lastWebhookAt: null,
};
const current = { ...old, id: "new-row", planId: "business", razorpaySubscriptionId: "sub_new" };

function webhook(event = "subscription.activated", overrides: Record<string, unknown> = {}, paymentId = "pay_1", createdAt = Math.floor(Date.now() / 1000), eventHeader?: string) {
  const body = Buffer.from(JSON.stringify({
    event, created_at: createdAt,
    payload: {
      subscription: { entity: { id: "sub_old", plan_id: "plan_basic",
        notes: { supportmi_organization_id: "org", supportmi_plan_id: "basic" }, ...overrides } },
      payment: { entity: { id: paymentId, status: "captured", amount: 11800, currency: "INR" } },
    },
  }));
  return handleRazorpayWebhook(body, createHmac("sha256", "test-webhook").update(body).digest("hex"), eventHeader);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test-webhook");
  db.$transaction.mockImplementation(async (fn) => fn(db));
  db.organizationSubscription.findUnique.mockResolvedValue(old);
  db.organizationSubscription.findFirst.mockResolvedValue(current);
  db.organizationBillingOperation.findUnique.mockResolvedValue(null);
  db.organizationBillingOperation.findFirst.mockResolvedValue(null);
  db.plan.findUniqueOrThrow.mockResolvedValue({
    maxAgents: 5, maxOrgAdmins: 2, maxBranches: 2, maxContacts: 10, maxTicketsMonth: 50, storageMb: 100,
  });
  db.organization.findUnique.mockResolvedValue({ storageUsedBytes: 0n, ticketCountMonth: 0, monthKey: 0 });
  db.user.count.mockResolvedValue(0);
  db.user.findMany.mockResolvedValue([]);
  db.branch.count.mockResolvedValue(0);
  db.customer.count.mockResolvedValue(0);
  db.user.findMany.mockResolvedValue([]);
  db.notification.createMany.mockResolvedValue({ count: 0 });
});
afterEach(() => vi.unstubAllEnvs());

describe("subscription webhook lifecycle", () => {
  it("cannot restore an older plan after a replacement subscription", async () => {
    await webhook();
    expect(db.organizationSubscription.update).not.toHaveBeenCalled();
    expect(db.organization.update).not.toHaveBeenCalled();
  });
  it("records a delayed historical charge without changing current access", async () => {
    await webhook("subscription.charged");
    expect(db.organizationSubscriptionCharge.create).toHaveBeenCalledOnce();
    expect(db.organization.update).not.toHaveBeenCalled();
  });
  it("deduplicates notices per payment while allowing notices for later renewals", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue(old);
    db.user.findMany.mockResolvedValue([{ email: "admin@example.test" }]);
    await webhook("subscription.charged", {}, "pay_1");
    await webhook("subscription.charged", {}, "pay_1");
    await webhook("subscription.charged", {}, "pay_2");
    expect(db.subscriptionEmailOutbox.upsert.mock.calls.map(([args]) => args.where.dedupeKey))
      .toEqual(["sub_old:subscription.charged:pay_1", "sub_old:subscription.charged:pay_1", "sub_old:subscription.charged:pay_2"]);
  });
  it("does not resurrect a cancelled current subscription", async () => {
    const cancelled = { ...old, status: "cancelled" };
    db.organizationSubscription.findUnique.mockResolvedValue(cancelled);
    db.organizationSubscription.findFirst.mockResolvedValue(cancelled);
    await webhook();
    expect(db.organizationSubscription.update).not.toHaveBeenCalled();
    expect(db.organization.update).not.toHaveBeenCalled();
  });
  it("does not regress an active subscription to authenticated at the same timestamp", async () => {
    const timestamp = 1_800_000_000;
    const active = { ...old, lastWebhookAt: new Date(timestamp * 1000) };
    db.organizationSubscription.findUnique.mockResolvedValue(active);
    db.organizationSubscription.findFirst.mockResolvedValue(active);
    await webhook("subscription.authenticated", {}, "pay_1", timestamp);
    expect(db.organizationSubscription.update).not.toHaveBeenCalled();
    expect(db.organization.update).not.toHaveBeenCalled();
  });
  it("activates a verified new checkout after the previous access expires", async () => {
    db.organizationSubscription.findUnique.mockResolvedValue({ ...old, status: "created", currentEnd: null });
    db.organizationSubscription.findFirst.mockResolvedValue({ ...current, status: "expired" });
    await webhook();
    expect(db.organization.update).toHaveBeenCalledWith({ where: { id: "org" }, data: { planId: "basic", isNew: false } });
  });
  it("does not replace an active platform assignment with an old checkout", async () => {
    db.organizationSubscription.findUnique.mockResolvedValue({ ...old, status: "created", currentEnd: null });
    db.organizationSubscription.findFirst.mockResolvedValue({ ...current, paymentMethod: "platform_managed" });
    await webhook();
    expect(db.organization.update).not.toHaveBeenCalled();
  });
  it("holds a captured checkout for reconciliation when usage exceeds the target", async () => {
    db.organizationSubscription.findUnique.mockResolvedValue({ ...old, status: "created", currentEnd: null });
    db.organizationSubscription.findFirst.mockResolvedValue({ ...current, status: "expired" });
    db.customer.count.mockResolvedValue(11);
    await webhook("subscription.charged");
    expect(db.organization.update).not.toHaveBeenCalled();
    expect(db.organizationBillingOperation.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: "reconciliation_required", paymentId: "pay_1",
        metadata: expect.objectContaining({ reason: "quota_exceeded_after_payment",
          violations: [{ resource: "Customers", used: 11, limit: 10 }] }) }),
    }));
  });
  it("ignores duplicate events and mismatched provider plans", async () => {
    db.razorpayWebhookEvent.findUnique.mockResolvedValueOnce({ id: "seen" });
    await webhook();
    expect(db.razorpayWebhookEvent.create).not.toHaveBeenCalled();
    db.organizationSubscription.findFirst.mockResolvedValue(old);
    await webhook("subscription.activated", { plan_id: "plan_wrong" });
    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("Guard A: replacement activation immediately cancels ONLY its proven source subscription", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const replacementOp = {
      id: "op_rep", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86_400_000), metadata: {},
    };
    db.organizationBillingOperation.findUnique.mockImplementation(async ({ where }: any) =>
      where.razorpaySubscriptionId === "sub_new" ? replacementOp : null);
    db.organizationSubscription.findUnique.mockImplementation(async ({ where }: any) =>
      where.razorpaySubscriptionId === "sub_new" ? current : old);
    db.organizationSubscription.findFirst.mockResolvedValue(current);
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({
      ok: true, status: 200,
      json: async () => ({ id: "sub_old", status: "expired", cancel_at_cycle_end: false }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await webhook("subscription.activated", { id: "sub_new", plan_id: "plan_basic" }, "pay_rep");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/subscriptions/sub_old/cancel");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ cancel_at_cycle_end: false });
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({
      where: { id: "old-row" },
      data: { status: "cancelled", cancelAtCycleEnd: false },
    });
  });

  it("Guard B: proven replaced source firing subscription.charged is immediately cancelled and flagged", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const replacedBy = {
      id: "op_rep", organizationId: "org", operation: "upgrade_now", status: "completed",
      sourceSubscriptionId: "sub_old", razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() - 86_400_000), metadata: {},
    };
    db.organizationBillingOperation.findUnique.mockResolvedValue(null);
    db.organizationBillingOperation.findFirst.mockImplementation(async ({ where }: any) =>
      where?.sourceSubscriptionId === "sub_old" ? replacedBy : null);
    db.organizationSubscription.findUnique.mockResolvedValue(old);
    db.organizationSubscription.findFirst.mockResolvedValue(current);
    db.user.findMany.mockResolvedValue([{ id: "platform_1" }]);
    db.organization.findUnique.mockResolvedValue({ name: "QA Workspace" });
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => ({
      ok: true, status: 200,
      json: async () => ({ id: "sub_old", status: "cancelled", cancel_at_cycle_end: false }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await webhook("subscription.charged", {}, "pay_dup_1", Math.floor(Date.now() / 1000), "evt_razorpay_dup_1");

    expect(db.razorpayWebhookEvent.create).toHaveBeenCalledWith({ data: { id: "evt_razorpay_dup_1", event: "subscription.charged" } });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/subscriptions/sub_old/cancel");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ cancel_at_cycle_end: false });
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({
      where: { id: "old-row" },
      data: { status: "cancelled", cancelAtCycleEnd: false },
    });
    expect(db.organizationBillingOperation.update).toHaveBeenCalledWith({
      where: { id: "op_rep" },
      data: {
        metadata: expect.objectContaining({
          duplicateChargeSourceSubscriptionId: "sub_old",
          duplicateChargePaymentId: "pay_dup_1",
          duplicateChargeEventId: "evt_razorpay_dup_1",
        }),
      },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: [expect.objectContaining({
        recipientId: "platform_1", type: "BILLING_DUPLICATE_CHARGE",
        title: "Possible duplicate subscription charge", entityType: "OrganizationSubscriptionRisk",
        entityId: "org", body: expect.stringContaining("pay_dup_1"),
      })],
    }));
  });

  it("retries exact source cancellation when Razorpay initially returns non-terminal state", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const replacementOp = {
      id: "op_retry", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86_400_000), metadata: {},
    };
    db.razorpayWebhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "evt_retry_cancel" });
    db.organizationBillingOperation.findUnique.mockImplementation(async ({ where }: any) =>
      where.razorpaySubscriptionId === "sub_new" ? replacementOp : null);
    db.organizationSubscription.findUnique.mockImplementation(async ({ where }: any) =>
      where.razorpaySubscriptionId === "sub_new" ? current : old);
    db.organizationSubscription.findFirst.mockResolvedValue(current);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "sub_old", status: "cancelled" }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(webhook("subscription.activated", { id: "sub_new", plan_id: "plan_basic" }, "pay_retry", Math.floor(Date.now() / 1000), "evt_retry_cancel"))
      .rejects.toThrow("Razorpay has not confirmed immediate cancellation");
    await expect(webhook("subscription.activated", { id: "sub_new", plan_id: "plan_basic" }, "pay_retry", Math.floor(Date.now() / 1000), "evt_retry_cancel"))
      .resolves.toEqual({ received: true });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({
      where: { id: "old-row" }, data: { status: "cancelled", cancelAtCycleEnd: false },
    });
  });

  it("does NOT cancel an unrelated subscription that has no replacement operation", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    db.organizationBillingOperation.findUnique.mockResolvedValue(null);
    db.organizationBillingOperation.findFirst.mockResolvedValue(null);
    await webhook("subscription.charged", {}, "pay_unrelated");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
