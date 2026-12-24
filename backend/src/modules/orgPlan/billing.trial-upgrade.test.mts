import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  organization: { findUnique: vi.fn(), update: vi.fn() }, plan: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn() },
  planPrice: { findUnique: vi.fn() },
  organizationSubscription: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  organizationBillingOperation: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(), $executeRaw: vi.fn(), $queryRaw: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
vi.mock("./planQuota.mts", () => ({ assertPlanQuota: vi.fn() }));
import { startOrganizationPlanChange } from "./billing.mts";

const day = 86_400_000;
const now = new Date("2026-12-18T12:00:00Z");
const price = { id: "price_2", amount: 200, currency: "INR", billingInterval: "monthly", razorpayPlanId: "plan_2" };
const target = { id: "business", code: "BUSINESS", name: "Business", description: null, sortOrder: 2 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  db.organization.findUnique.mockResolvedValue({ billingCountry: "US", users: [] });
  db.plan.findFirst.mockResolvedValue(target);
  db.planPrice.findUnique.mockResolvedValue(price);
  db.$transaction.mockImplementation(async (callback) => callback(db));
  db.organizationBillingOperation.create.mockResolvedValue({ id: "op_1" });
  db.organizationBillingOperation.update.mockResolvedValue({});
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = String(url);
    const body = path.endsWith("/plans/plan_2")
      ? { id: "plan_2", period: "monthly", interval: 1, item: { amount: 20000, currency: "INR" } }
      : path.endsWith("/subscriptions/sub_old") ? { id: "sub_old", status: "authenticated", plan_id: "plan_1" }
      : path.endsWith("/subscriptions") ? { id: "sub_new" } : null;
    if (!body) throw new Error(`Unexpected request ${path}`);
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("immediate upgrades before recurring billing starts", () => {
  it("confirms an in-place upgrade only after an explicit review", async () => {
    const source = {
      id: "source", organizationId: "org", planId: "basic", plan: { code: "BASIC", sortOrder: 1 },
      status: "active", paymentMethod: "card", lastPaymentId: "pay_1", razorpaySubscriptionId: "sub_old",
      razorpayPlanId: "plan_1", currency: "INR", billingInterval: "monthly", trialEndsAt: null,
      currentStart: new Date(now.getTime() - 15 * day), currentEnd: new Date(now.getTime() + 15 * day),
      price: 100, taxableAmount: 100, grossAmount: 100,
    };
    let saved: any = null;
    let providerPlan = "plan_1";
    db.organizationSubscription.findFirst.mockResolvedValue(source);
    db.organizationSubscription.findUnique.mockResolvedValue(source);
    db.organizationBillingOperation.findFirst.mockImplementation(async ({ where }) => where.operation === "scheduled_plan_change" ? null : saved);
    db.organizationBillingOperation.create.mockImplementation(async ({ data }) => (saved = { ...data, id: "op_1" }));
    db.organizationBillingOperation.update.mockImplementation(async ({ data }) => Object.assign(saved, data));
    db.organizationBillingOperation.updateMany.mockImplementation(async ({ data }) => { Object.assign(saved, data); return { count: 1 }; });
    const requests = vi.fn(async (url: string, options?: RequestInit) => {
      const path = String(url);
      if (path.endsWith("/subscriptions/sub_old") && options?.method === "PATCH") providerPlan = "plan_2";
      const body = path.endsWith("/subscriptions/sub_old") ? { id: "sub_old", status: "active", plan_id: providerPlan }
        : path.endsWith("/payments/pay_1") ? { id: "pay_1", method: "card", international: true, subscription_id: "sub_old" }
        : path.endsWith("/plans/plan_2") ? { id: "plan_2", period: "monthly", interval: 1, item: { amount: 20000, currency: "INR" } } : null;
      if (!body) throw new Error(`Unexpected request ${path}`);
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", requests);
    expect(await startOrganizationPlanChange("org", "user", "BUSINESS", "INR", "monthly", "now")).toMatchObject({ inPlaceReview: true });
    expect(providerPlan).toBe("plan_1");
    const confirmed = await startOrganizationPlanChange("org", "user", "BUSINESS", "INR", "monthly", "now", undefined, "op_1");
    expect(confirmed).toMatchObject({ status: "completed" });
    expect(providerPlan).toBe("plan_2");
    expect(db.organization.update).toHaveBeenCalledWith({ where: { id: "org" }, data: { planId: "business", isNew: false } });
  });

  it("prepares an eligible international card upgrade without changing the provider before confirmation", async () => {
    db.organizationSubscription.findFirst.mockResolvedValue({
      planId: "basic", plan: { code: "BASIC", sortOrder: 1 }, status: "active", paymentMethod: "card", lastPaymentId: "pay_1",
      razorpaySubscriptionId: "sub_old", razorpayPlanId: "plan_1", currency: "INR", billingInterval: "monthly",
      currentStart: new Date(now.getTime() - 15 * day), currentEnd: new Date(now.getTime() + 15 * day), trialEndsAt: null,
      price: 100, taxableAmount: 100, grossAmount: 100,
    });
    const requests = vi.fn(async (url: string, _options?: RequestInit) => {
      const path = String(url);
      const body = path.endsWith("/subscriptions/sub_old") ? { id: "sub_old", status: "active", plan_id: "plan_1" }
        : path.endsWith("/payments/pay_1") ? { id: "pay_1", method: "card", international: true, subscription_id: "sub_old" }
        : path.endsWith("/plans/plan_2") ? { id: "plan_2", period: "monthly", interval: 1, item: { amount: 20000, currency: "INR" } } : null;
      if (!body) throw new Error(`Unexpected request ${path}`);
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", requests);
    const result = await startOrganizationPlanChange("org", "user", "BUSINESS", "INR", "monthly", "now");
    expect(result).toMatchObject({ inPlaceReview: true, operationId: "op_1", amountToday: 50 });
    expect(db.organizationBillingOperation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ metadata: expect.objectContaining({ inPlace: true }) }),
    }));
    expect(requests.mock.calls.every(([, options]) => !options || (options as RequestInit).method !== "PATCH")).toBe(true);
  });

  it("charges the remaining trial days and schedules recurring billing at trial end", async () => {
    const end = new Date(now.getTime() + 15 * day);
    db.organizationSubscription.findFirst.mockResolvedValue({
      planId: "basic", plan: { code: "BASIC", sortOrder: 1 }, status: "trialing",
      razorpaySubscriptionId: "trial_org", razorpayPlanId: "trial_basic", currency: "INR",
      billingInterval: "monthly", currentStart: new Date(now.getTime() - 15 * day),
      currentEnd: end, trialEndsAt: end, createdAt: new Date(now.getTime() - 15 * day),
    });
    const result = await startOrganizationPlanChange("org", "user", "BUSINESS", "INR", "monthly", "now");
    expect(result).toMatchObject({ singleCheckoutUpgrade: true, subscriptionId: "sub_new", amountToday: 100, effectiveAt: end });
    expect(db.organizationBillingOperation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ operation: "upgrade_now", metadata: expect.objectContaining({ isFreeTrial: true }) }),
    }));
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/subscriptions"), expect.objectContaining({
      method: "POST", body: expect.stringContaining('"addons":[{"item":{"name":"Business upgrade through renewal","amount":10000,"currency":"INR"}}]'),
    }));
  });

  it("credits already paid coverage for a second upgrade before the first recurring cycle", async () => {
    const end = new Date(now.getTime() + 15 * day);
    db.organizationSubscription.findFirst.mockResolvedValue({
      planId: "basic", plan: { code: "BASIC", sortOrder: 1 }, status: "authenticated",
      razorpaySubscriptionId: "sub_old", razorpayPlanId: "plan_1", currency: "INR",
      billingInterval: "monthly", currentStart: end, currentEnd: end, trialEndsAt: null,
      price: 100, taxableAmount: 100, grossAmount: 100,
    });
    db.organizationBillingOperation.findFirst.mockImplementation(async ({ where }) =>
      where.razorpaySubscriptionId === "sub_old" ? { id: "prior" } : null);
    const result = await startOrganizationPlanChange("org", "user", "BUSINESS", "INR", "monthly", "now");
    expect(result).toMatchObject({ singleCheckoutUpgrade: true, subscriptionId: "sub_new", amountToday: 50, effectiveAt: end });
    expect(db.organizationBillingOperation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ metadata: expect.objectContaining({ sourcePrepaidFuture: true }) }),
    }));
  });
});
