import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  organizationSubscription: { findFirst: vi.fn() },
  organization: { findUnique: vi.fn() },
  plan: { findFirst: vi.fn() },
  planPrice: { findUnique: vi.fn(), update: vi.fn() },
  organizationBillingOperation: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
vi.mock("@/modules/orgPlan/planQuota.mts", () => ({
  assertPlanQuota: vi.fn().mockResolvedValue(undefined),
  PlanQuotaError: class PlanQuotaError extends Error {},
}));

import { startOrganizationPlanChange } from "./billing.mts";

const price = {
  id: "price_business_monthly_inr", amount: 2499, currency: "INR",
  billingInterval: "monthly", razorpayPlanId: "plan_business",
};
const target = {
  id: "plan_business_local", code: "BUSINESS", name: "Business", description: "Business plan",
  sortOrder: 2, maxAgents: 50, maxOrgAdmins: 5, maxBranches: 10, maxContacts: 500,
  storageMb: 25_600, maxTicketsMonth: 1000, prices: [price],
};
const current = {
  id: "subscription_source_row", organizationId: "org_qa", planId: "plan_basic_local",
  razorpayPlanId: "plan_basic", razorpaySubscriptionId: "sub_source_qa", status: "active",
  paymentMethod: "upi", currency: "INR", billingInterval: "monthly", currentStart: new Date(Date.now() - 1000),
  currentEnd: new Date(Date.now() + 86400_000), trialEndsAt: null, cancelAtCycleEnd: false,
  plan: { id: "plan_basic_local", code: "BASIC", name: "Basic", sortOrder: 1 },
};
const organization = {
  id: "org_qa", billingCountry: "IN", users: [{ name: "QA Billing User", email: "qa@example.test", phone: null }],
};

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function replacementOperation(status = "pending") {
  return {
    id: "op_replacement", organizationId: "org_qa", operation: "scheduled_plan_change", status,
    sourceSubscriptionId: current.razorpaySubscriptionId, targetPlanId: target.id,
    currency: "INR", billingInterval: "monthly", amount: 2948.82, taxableAmount: 2499,
    taxRateBps: 1800, taxAmount: 449.82, grossAmount: 2948.82, taxJurisdiction: "IN",
    razorpayPlanId: "plan_business", razorpaySubscriptionId: "sub_replacement_qa",
    startAt: current.currentEnd, expiresAt: new Date(Date.now() + 10 * 60_000), metadata: {},
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  db.organizationSubscription.findFirst.mockResolvedValue(current);
  db.organization.findUnique.mockResolvedValue(organization);
  db.plan.findFirst.mockResolvedValue(target);
  db.organizationBillingOperation.create.mockResolvedValue({ id: "op_new_replacement" });
  db.organizationBillingOperation.update.mockResolvedValue({});
  db.planPrice.findUnique.mockResolvedValue(price);
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
});

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("scheduled plan-change retry and interrupted checkout recovery", () => {
  it("reuses the same pending replacement subscription after checkout is dismissed", async () => {
    const pending = replacementOperation("pending");
    db.organizationBillingOperation.findFirst
      .mockResolvedValueOnce(pending) // current open scheduled operation
      .mockResolvedValueOnce(null) // no different operation blocks the request
      .mockResolvedValueOnce(pending); // createDeferredSubscription resumes it
    const fetch = vi.fn(async (input: unknown) => {
      expect(String(input)).toContain(`/subscriptions/${current.razorpaySubscriptionId}`);
      return response({ id: current.razorpaySubscriptionId, status: "active", has_scheduled_changes: false });
    });
    vi.stubGlobal("fetch", fetch);

    const result = await startOrganizationPlanChange("org_qa", "user_qa", "BUSINESS", "INR", "monthly", "renewal");

    expect(result).toMatchObject({ operationId: pending.id, subscriptionId: pending.razorpaySubscriptionId });
    expect(fetch).toHaveBeenCalledOnce();
    expect(db.organizationBillingOperation.create).not.toHaveBeenCalled();
    expect(db.organizationBillingOperation.update).not.toHaveBeenCalled();
  });

  it("reconciles a confirmed in-place no-op before creating one replacement checkout", async () => {
    organization.billingCountry = "US";
    const interruptedInPlace = {
      ...replacementOperation("reconciliation_required"),
      razorpaySubscriptionId: null,
      metadata: { inPlaceScheduled: true },
    };
    db.organizationBillingOperation.findFirst
      .mockResolvedValueOnce(interruptedInPlace) // previous in-place attempt
      .mockResolvedValueOnce(null) // no other operation blocks the retry
      .mockResolvedValueOnce(null); // old row is failed before replacement lookup
    const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith(`/subscriptions/${current.razorpaySubscriptionId}`)) {
        return response({ id: current.razorpaySubscriptionId, status: "active", plan_id: current.razorpayPlanId, has_scheduled_changes: false });
      }
      if (url.endsWith(`/plans/${price.razorpayPlanId}`)) {
        return response({ id: price.razorpayPlanId, period: "monthly", interval: 1, item: { amount: 249900, currency: "INR", active: true } });
      }
      if (url.endsWith("/subscriptions") && init?.method === "POST") {
        return response({ id: "sub_new_replacement_qa", status: "created" });
      }
      throw new Error(`Unexpected Razorpay request: ${init?.method ?? "GET"} ${url}`);
    });
    vi.stubGlobal("fetch", fetch);

    const result = await startOrganizationPlanChange("org_qa", "user_qa", "BUSINESS", "INR", "monthly", "renewal");

    expect(result).toMatchObject({ operationId: "op_new_replacement", subscriptionId: "sub_new_replacement_qa" });
    expect(db.organizationBillingOperation.update).toHaveBeenCalledWith({
      where: { id: interruptedInPlace.id }, data: { status: "failed" },
    });
    expect(db.organizationBillingOperation.create).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.filter(([input, init]) => String(input).endsWith("/subscriptions") && init?.method === "POST")).toHaveLength(1);
  });
});
