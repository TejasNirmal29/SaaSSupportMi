import { createHmac, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { hasSubscriptionAccess } from "@/lib/subscriptionAccess.mts";
import { startOrganizationCheckout, verifyOrganizationCheckout } from "@/modules/orgPlan/billing.mts";
import { calculateSubscriptionTax } from "@/modules/orgPlan/subscriptionTax.mts";
import platformService from "./service.mts";

describe("platform provisioning and payment handoff", () => {
  const suffix = randomUUID();
  const orgIds: string[] = [];
  const planIds: string[] = [];
  const actorIds: string[] = [];

  afterAll(async () => {
    if (orgIds.length) {
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    }
    if (actorIds.length) await prisma.user.deleteMany({ where: { id: { in: actorIds } } });
    if (planIds.length) await prisma.plan.deleteMany({ where: { id: { in: planIds } } });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  it("creates unpaid yearly and managed custom organizations, then forces a paid mandate to a new plan", async () => {
    if (process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) throw Error("Integration database mismatch");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_local");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-platform-checkout");
    const actor = await prisma.user.create({ data: {
      name: "Test operator", email: `operator-${suffix}@example.test`, phone: "9876543210",
      passwordHash: "unused", role: "PLATFORM_SUPER_ADMIN",
    } });
    actorIds.push(actor.id);
    const paid = await prisma.plan.create({ data: {
      code: `TEST_${suffix}`.toUpperCase(), name: "Test Business", isPublic: true, monthlyPriceInr: 2499,
      prices: { create: [
        { currency: "INR", billingInterval: "monthly", amount: 2499 },
        { currency: "INR", billingInterval: "yearly", amount: 28488.60 },
      ] },
    } });
    planIds.push(paid.id);
    const existingCustom = await prisma.plan.findUnique({ where: { code: "CUSTOMIZE" } });
    const custom = existingCustom ?? await prisma.plan.create({ data: {
      code: "CUSTOMIZE", name: "Customize", isPublic: false, monthlyPriceInr: 0,
    } });
    if (!existingCustom) planIds.push(custom.id);
    const preview = await platformService.planPricePreview({
      planCode: paid.code, billingInterval: "yearly", currency: "INR", country: "IN",
    });
    expect(preview).toMatchObject({ taxableAmount: 28488.6, taxAmount: 5127.95, grossAmount: 33616.55 });
    const common = {
      status: "ACTIVE" as const, adminName: "Test Admin", adminPhone: "9876543211",
      adminPassword: "TestPassword123!", billingCountry: "IN", currency: "INR" as const,
      billingInterval: "yearly" as const,
    };
    const org = await platformService.createOrganization({
      ...common, name: "Paid test", slug: `paid-${suffix}`, planCode: paid.code,
      billingMode: "unpaid", adminEmail: `paid-${suffix}@example.test`,
    }, actor as any);
    orgIds.push(org.id);
    expect(org.subscription?.status).toBe("unpaid");
    expect(org.subscription).toBeTruthy();
    expect(hasSubscriptionAccess({ ...org.subscription!, trialEndsAt: null })).toBe(false);
    expect(org.subscription?.billingInterval).toBe("yearly");
    const admin = await prisma.user.findFirstOrThrow({ where: { organizationId: org.id } });

    const managed = await platformService.createOrganization({
      ...common, name: "Custom test", slug: `custom-${suffix}`, planCode: custom.code,
      billingMode: "platform_managed", adminEmail: `custom-${suffix}@example.test`,
    }, actor as any);
    orgIds.push(managed.id);
    expect(managed.subscription?.status).toBe("active");
    expect(managed.subscription?.currentEnd).toBeInstanceOf(Date);
    expect(managed.subscription).toBeTruthy();
    expect(hasSubscriptionAccess({ ...managed.subscription!, trialEndsAt: null })).toBe(true);

    const plans = new Map<string, any>();
    const subscriptions = new Map<string, any>();
    let gross = 0;
    vi.stubGlobal("fetch", vi.fn(async (raw: string, options: RequestInit = {}) => {
      const url = new URL(raw);
      const path = url.pathname;
      const body = options.body ? JSON.parse(String(options.body)) : {};
      let result: any;
      if (path === "/v1/plans" && options.method === "GET") result = { items: [...plans.values()] };
      else if (path === "/v1/plans" && options.method === "POST") {
        const id = `plan_${plans.size + 1}`;
        result = { id, ...body };
        plans.set(id, result);
      } else if (path.startsWith("/v1/plans/")) result = plans.get(path.split("/").pop()!);
      else if (path === "/v1/subscriptions" && options.method === "POST") {
        const id = `sub_${subscriptions.size + 1}`;
        result = { id, ...body, status: "created" };
        subscriptions.set(id, result);
      } else if (path.endsWith("/cancel")) {
        result = subscriptions.get(path.split("/")[3]);
        result.status = "cancelled";
      } else if (path.startsWith("/v1/subscriptions/")) result = subscriptions.get(path.split("/").pop()!);
      else if (path.startsWith("/v1/payments/")) result = { id: "pay_test", subscription_id: "sub_1", status: "captured", amount: gross, currency: "INR" };
      if (!result) throw Error(`Unexpected simulated provider request: ${path}`);
      return { ok: true, status: 200, json: async () => result } as Response;
    }));
    const checkout = await startOrganizationCheckout(org.id, admin.id, paid.code, "INR", "yearly");
    expect(checkout.plan.billingInterval).toBe("yearly");
    const remote = subscriptions.get(checkout.subscriptionId);
    remote.status = "active";
    remote.current_start = Math.floor(Date.now() / 1000);
    remote.current_end = remote.current_start + 365 * 86400;
    const tax = calculateSubscriptionTax({ baseAmount: 28488.60, currency: "INR", country: "IN" });
    gross = Math.round(tax.grossAmount * 100);
    const signature = createHmac("sha256", "test-platform-checkout").update(`pay_test|${checkout.subscriptionId}`).digest("hex");
    await verifyOrganizationCheckout({ organizationId: org.id, subscriptionId: checkout.subscriptionId, paymentId: "pay_test", signature });
    const active = await prisma.organizationSubscription.findFirstOrThrow({ where: { organizationId: org.id, status: "active" } });
    expect(hasSubscriptionAccess(active)).toBe(true);
    expect(Number(active.grossAmount)).toBe(tax.grossAmount);
    const terms = { billingInterval: "monthly", currency: "INR", billingMode: "platform_managed" as const, forcePlanOverride: false };
    await expect(platformService.assignPlan(org.id, custom.code, null, actor as any, undefined, terms)).rejects.toThrow("Force plan override");
    await platformService.assignPlan(org.id, paid.code, null, actor as any, undefined, {
      ...terms, billingMode: "unpaid", forcePlanOverride: true,
    });
    expect(remote.status).toBe("cancelled");
    const unpaid = await prisma.organizationSubscription.findFirstOrThrow({
      where: { organizationId: org.id, status: "unpaid" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(unpaid.billingInterval).toBe("monthly");
    expect(hasSubscriptionAccess(unpaid)).toBe(false);
    await platformService.assignPlan(org.id, custom.code, null, actor as any, undefined, { ...terms, forcePlanOverride: true });
    const updated = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(updated.planId).toBe(custom.id);
    expect((await prisma.organizationSubscription.findUniqueOrThrow({ where: { id: active.id } })).status).toBe("cancelled");
  }, 60_000);
});
