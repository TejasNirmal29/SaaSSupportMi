import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  operation: vi.fn(), operationUpdate: vi.fn(), sourceUpdateMany: vi.fn(), raw: vi.fn(), transaction: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    organizationBillingOperation: { findUnique: mocks.operation, update: mocks.operationUpdate },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));

import { abortImmediatePlanUpgrade } from "./billing.mts";

function providerResponse(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload } as Response;
}

function operation(overrides: Record<string, unknown> = {}) {
  return {
    id: "op_upgrade", organizationId: "org_acme", operation: "upgrade_now", status: "pending",
    sourceSubscriptionId: "sub_source", targetPlanId: "plan_enterprise", currency: "INR", billingInterval: "monthly",
    amount: 100, razorpayOrderId: "order_proration", razorpaySubscriptionId: "sub_replacement",
    metadata: { targetPrice: 1000 }, ...overrides,
  };
}

function setupProvider(options: { refundStatus?: string; refunded?: number } = {}) {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  let replacementCancelled = false;
  vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method ?? "GET");
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body });
    if (url.endsWith("/subscriptions/sub_replacement") && method === "GET") return providerResponse({ id: "sub_replacement", status: replacementCancelled ? "cancelled" : "authenticated" });
    if (url.endsWith("/subscriptions/sub_replacement/cancel")) {
      replacementCancelled = true;
      return providerResponse({ id: "sub_replacement", status: "cancelled" });
    }
    if (url.endsWith("/orders/order_proration") && method === "GET") return providerResponse({
      id: "order_proration", receipt: "op_upgrade", amount: 10000, currency: "INR",
      notes: { supportmi_operation_id: "op_upgrade", supportmi_organization_id: "org_acme", supportmi_plan_id: "plan_enterprise" },
    });
    if (url.endsWith("/orders/order_proration/payments")) return providerResponse({ items: [{
      id: "pay_proration", order_id: "order_proration", amount: 10000, currency: "INR", status: "captured",
    }] });
    if (url.endsWith("/payments/pay_proration") && method === "GET") return providerResponse({
      id: "pay_proration", order_id: "order_proration", amount: 10000, amount_refunded: options.refunded ?? 0,
      currency: "INR", status: options.refunded === 10000 ? "refunded" : "captured",
    });
    if (url.includes("/payments/pay_proration/refunds?")) return providerResponse({ items: [] });
    if (url.endsWith("/payments/pay_proration/refund")) return providerResponse({
      id: "rfnd_proration", amount: body?.amount, status: options.refundStatus ?? "processed",
      notes: body?.notes,
    });
    if (url.endsWith("/subscriptions/sub_source") && method === "GET") return providerResponse({ id: "sub_source", status: "active", cancel_at_cycle_end: false });
    throw new Error(`Unexpected mock Razorpay request: ${method} ${url}`);
  }));
  return calls;
}

describe("abort immediate upgrade billing operation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
    mocks.operation.mockResolvedValue(operation());
    mocks.operationUpdate.mockResolvedValue({});
    mocks.sourceUpdateMany.mockResolvedValue({ count: 1 });
    mocks.raw.mockResolvedValue([]);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $executeRaw: mocks.raw,
      $queryRaw: mocks.raw,
      organizationBillingOperation: { findUnique: mocks.operation, update: mocks.operationUpdate },
      organizationSubscription: { updateMany: mocks.sourceUpdateMany },
      organizationPlanOffer: { findFirst: vi.fn(), update: vi.fn() },
    }));
  });

  it("cancels the replacement and refunds a captured proration payment", async () => {
    const calls = setupProvider();
    const result = await abortImmediatePlanUpgrade({ organizationId: "org_acme", operationId: "op_upgrade" });

    expect(result).toEqual({ status: "cancelled", refunded: true, amount: 100, currency: "INR" });
    expect(calls.some((call) => call.url.endsWith("/payments/pay_proration/refund") && call.body?.amount === 10000)).toBe(true);
    expect(mocks.operationUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "cancelled" }) }));
  });

  it("keeps the operation recoverable while Razorpay processes the refund", async () => {
    setupProvider({ refundStatus: "pending" });
    const result = await abortImmediatePlanUpgrade({ organizationId: "org_acme", operationId: "op_upgrade" });

    expect(result).toMatchObject({ status: "refund_pending", refunded: false, amount: 100, currency: "INR" });
    expect(mocks.operationUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "reconciliation_required" }) }));
  });

  it("rejects an operation from a different organization before contacting Razorpay", async () => {
    mocks.operation.mockResolvedValue(operation({ organizationId: "org_other" }));
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await expect(abortImmediatePlanUpgrade({ organizationId: "org_acme", operationId: "op_upgrade" })).rejects.toThrow("not found");
    expect(fetch).not.toHaveBeenCalled();
  });
});
