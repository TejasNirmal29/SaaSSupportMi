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
  branch: { count: vi.fn() }, customer: { count: vi.fn() },
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
import { handleRazorpayWebhook, verifyBillingOperation } from "./billing.mts";

const old = {
  id: "old-row", organizationId: "org", planId: "basic", razorpayPlanId: "plan_basic",
  razorpaySubscriptionId: "sub_old", status: "active", paymentMethod: "card",
  currency: "INR", billingInterval: "monthly", grossAmount: 118, taxableAmount: 100,
  taxAmount: 18, taxRateBps: 1800, taxJurisdiction: "IN", currentEnd: new Date(Date.now() + 86400000),
  trialEndsAt: null, lastWebhookAt: null,
};
const current = { ...old, id: "new-row", planId: "business", razorpaySubscriptionId: "sub_new" };

function webhook(event = "subscription.activated", overrides: Record<string, unknown> = {}, paymentId = "pay_1", createdAt = Math.floor(Date.now() / 1000)) {
  const body = Buffer.from(JSON.stringify({
    event, created_at: createdAt,
    payload: {
      subscription: { entity: { id: "sub_old", plan_id: "plan_basic",
        notes: { supportmi_organization_id: "org", supportmi_plan_id: "basic" }, ...overrides } },
      payment: { entity: { id: paymentId, status: "captured", amount: 11800, currency: "INR" } },
    },
  }));
  return handleRazorpayWebhook(body, createHmac("sha256", "test-webhook").update(body).digest("hex"), undefined);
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
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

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

  it("requests source cycle-end cancellation after replacement authorization even when Razorpay omits the flag", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const startsAt = new Date(Date.now() + 86400000);
    const operation = {
      id: "op_scheduled", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", targetPlanId: "plan_business", razorpayPlanId: "plan_new",
      razorpaySubscriptionId: "sub_new", startAt: startsAt, currency: "INR", billingInterval: "monthly",
      taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118, taxJurisdiction: "IN", metadata: {},
    };
    const source = { ...old, cancelAtCycleEnd: false };
    db.organizationBillingOperation.findUnique.mockResolvedValue(operation);
    db.organizationSubscription.findUnique.mockResolvedValue(source);
    const requests: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: RequestInit) => {
      requests.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null });
      return { ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) } as Response;
    }));
    const body = Buffer.from(JSON.stringify({
      event: "subscription.authenticated", created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: { entity: { id: "sub_new", plan_id: "plan_new", notes: {
          supportmi_operation_id: "op_scheduled", supportmi_organization_id: "org",
        } } },
      },
    }));
    const signature = createHmac("sha256", "test-webhook").update(body).digest("hex");

    await handleRazorpayWebhook(body, signature, undefined);

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ url: expect.stringContaining("/subscriptions/sub_old/cancel"), body: { cancel_at_cycle_end: true } });
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({ where: { id: "old-row" }, data: { cancelAtCycleEnd: true } });
    expect(db.organizationBillingOperation.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "op_scheduled" }, data: { metadata: expect.objectContaining({ sourceCancellationState: "confirmed" }) },
    }));
  });

  it("recovers a scheduled source cancellation after the provider accepted it but local confirmation was interrupted", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const operation = {
      id: "op_scheduled", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", targetPlanId: "plan_business", razorpayPlanId: "plan_new",
      razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86400000), metadata: {
        sourceCancellationState: "requesting", sourceCancellationRequestedAt: new Date(Date.now() - 31_000).toISOString(),
      },
    };
    db.organizationBillingOperation.findUnique.mockResolvedValue(operation);
    db.razorpayWebhookEvent.findUnique.mockResolvedValue({ id: "already-recorded" });
    db.organizationSubscription.findUnique.mockResolvedValue({ ...old, cancelAtCycleEnd: false });
    const requests: Array<{ method: string; url: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: RequestInit) => {
      requests.push({ method: String(init?.method ?? "GET"), url: String(input) });
      if (init?.method === "POST") return { ok: false, status: 409, json: async () => ({ error: { description: "Subscription already cancelled" } }) } as Response;
      return { ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) } as Response;
    }));
    const body = Buffer.from(JSON.stringify({
      event: "subscription.authenticated", created_at: Math.floor(Date.now() / 1000),
      payload: { subscription: { entity: { id: "sub_new", plan_id: "plan_new", notes: {
        supportmi_operation_id: "op_scheduled", supportmi_organization_id: "org",
      } } } },
    }));
    const signature = createHmac("sha256", "test-webhook").update(body).digest("hex");

    await expect(handleRazorpayWebhook(body, signature, undefined)).resolves.toEqual({ received: true });

    expect(requests.map((request) => request.method)).toEqual(["POST", "GET"]);
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({ where: { id: "old-row" }, data: { cancelAtCycleEnd: true } });
  });

  it("retries source cancellation when checkout verification is repeated after authorization", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const operation = {
      id: "op_scheduled", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", targetPlanId: "plan_business", razorpayPlanId: "plan_new",
      razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86400000), metadata: {},
    };
    db.organizationBillingOperation.findUnique.mockResolvedValue(operation);
    db.organizationSubscription.findUnique.mockResolvedValue({ ...old, cancelAtCycleEnd: false });
    const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
      expect(String(input)).toContain("/subscriptions/sub_old/cancel");
      expect(JSON.parse(String(init?.body))).toEqual({ cancel_at_cycle_end: true });
      return { ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) } as Response;
    });
    vi.stubGlobal("fetch", fetch);
    const signature = createHmac("sha256", "test-secret").update("pay_new|sub_new").digest("hex");

    await expect(verifyBillingOperation({ organizationId: "org", operationId: "op_scheduled", paymentId: "pay_new", subscriptionId: "sub_new", signature }))
      .resolves.toMatchObject({ status: "authorized" });

    expect(fetch).toHaveBeenCalledOnce();
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({ where: { id: "old-row" }, data: { cancelAtCycleEnd: true } });
  });

  it("does not cancel the current subscription when replacement checkout is still pending", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const operation = {
      id: "op_scheduled", organizationId: "org", operation: "scheduled_plan_change", status: "pending",
      sourceSubscriptionId: "sub_old", targetPlanId: "plan_business", razorpayPlanId: "plan_new",
      razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86400000), metadata: {}, lastWebhookAt: null,
    };
    db.organizationBillingOperation.findUnique.mockImplementation(async ({ where }: any) =>
      where.razorpaySubscriptionId === "sub_new" ? operation : null);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const body = Buffer.from(JSON.stringify({
      event: "subscription.pending", created_at: Math.floor(Date.now() / 1000),
      payload: { subscription: { entity: { id: "sub_new", plan_id: "plan_new", notes: {
        supportmi_operation_id: "op_scheduled", supportmi_organization_id: "org",
      } } } },
    }));
    const signature = createHmac("sha256", "test-webhook").update(body).digest("hex");

    await expect(handleRazorpayWebhook(body, signature, undefined)).resolves.toEqual({ received: true });

    expect(fetch).not.toHaveBeenCalled();
    expect(db.organizationSubscription.update).not.toHaveBeenCalled();
  });

  it("routes the source subscription webhook through the same idempotent cancellation path", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    const operation = {
      id: "op_scheduled", organizationId: "org", operation: "scheduled_plan_change", status: "authorized",
      sourceSubscriptionId: "sub_old", targetPlanId: "plan_business", razorpayPlanId: "plan_new",
      razorpaySubscriptionId: "sub_new", startAt: new Date(Date.now() + 86400000), metadata: {},
    };
    db.organizationSubscription.findFirst.mockResolvedValue(old);
    db.organizationBillingOperation.findUnique.mockImplementation(async ({ where }: any) =>
      where.id === "op_scheduled" ? operation : null);
    db.organizationBillingOperation.findFirst.mockImplementation(async ({ where }: any) =>
      where.sourceSubscriptionId === "sub_old" && where.status?.in ? null :
        where.sourceSubscriptionId === "sub_old" && where.status === "authorized" ? operation : null);
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: "sub_old", status: "active" }) } as Response));
    vi.stubGlobal("fetch", fetch);

    await webhook("subscription.charged");

    expect(fetch).toHaveBeenCalledOnce();
    expect(db.organizationSubscription.update).toHaveBeenCalledWith({ where: { id: "old-row" }, data: { cancelAtCycleEnd: true } });
  });
});
