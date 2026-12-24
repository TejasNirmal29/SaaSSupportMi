import { createHash, createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { reserveStorageBytes, reserveTicketSlot } from "@/lib/planLimits.mts";
import { handleRazorpayWebhook, verifyOrganizationCheckout } from "./billing.mts";

describe("billing lifecycle with PostgreSQL", () => {
  const suffix = randomUUID();
  const planIds: string[] = [], eventIds: string[] = [];
  let organizationId = "";
  const subscriptionId = "sub_" + suffix;
  const paymentId = "pay_" + suffix;
  const oldSubscriptionId = "sub_old_" + suffix;
  const sign = (value: string, secret: string) => createHmac("sha256", secret).update(value).digest("hex");

  beforeAll(async () => {
    if (process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) throw Error("Integration database mismatch");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test-webhook");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_local");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-checkout");
    const oldPlan = await prisma.plan.create({ data: { code: "OLD_" + suffix, name: "Old" } });
    planIds.push(oldPlan.id);
    const target = await prisma.plan.create({ data: { code: "NEW_" + suffix, name: "New", storageMb: 1 } });
    planIds.push(target.id);
    const org = await prisma.organization.create({ data: {
      name: "Billing test", slug: "billing-" + suffix, planId: oldPlan.id, monthKey: 202612,
      storageUsedBytes: 2n * 1048576n,
    } });
    organizationId = org.id;
    await prisma.organizationSubscription.create({ data: {
      organizationId, planId: oldPlan.id, razorpaySubscriptionId: oldSubscriptionId,
      razorpayPlanId: "plan_old", status: "expired", currentEnd: new Date(Date.now() - 86400000),
    } });
    await prisma.organizationSubscription.create({ data: {
      organizationId, planId: target.id, razorpaySubscriptionId: subscriptionId, razorpayPlanId: "plan_new",
      status: "created", currency: "INR", billingInterval: "monthly", price: 100,
      taxableAmount: 100, taxRateBps: 1800, taxAmount: 18, grossAmount: 118, taxJurisdiction: "IN",
    } });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const body = url.endsWith("/subscriptions/" + subscriptionId)
        ? { id: subscriptionId, plan_id: "plan_new", status: "active", current_start: Math.floor(Date.now() / 1000),
            current_end: Math.floor(Date.now() / 1000) + 86400, notes: { supportmi_organization_id: organizationId, supportmi_plan_id: target.id } }
        : url.endsWith("/payments/" + paymentId)
          ? { id: paymentId, subscription_id: subscriptionId, status: "captured", amount: 11800, currency: "INR" }
          : null;
      if (!body) throw Error("Unexpected provider request");
      return { ok: true, status: 200, json: async () => body };
    }));
  });
  afterAll(async () => {
    if (eventIds.length) await prisma.razorpayWebhookEvent.deleteMany({ where: { id: { in: eventIds } } });
    if (organizationId) await prisma.organization.delete({ where: { id: organizationId } });
    if (planIds.length) await prisma.plan.deleteMany({ where: { id: { in: planIds } } });
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
    await prisma.$disconnect();
  });
  async function deliver(event: string, id: string, plan: string, planId: string) {
    const body = Buffer.from(JSON.stringify({ event, created_at: Math.floor(Date.now() / 1000), payload: {
      subscription: { entity: { id, plan_id: plan, notes: { supportmi_organization_id: organizationId, supportmi_plan_id: planId } } },
      payment: { entity: { id: paymentId, status: "captured", amount: 11800, currency: "INR" } },
    } }));
    eventIds.push(createHash("sha256").update(body).digest("hex"));
    await handleRazorpayWebhook(body, sign(body.toString(), "test-webhook"), undefined);
    return body;
  }
  it("holds an over-quota payment, resumes after usage falls and ignores an old mandate", async () => {
    const body = await deliver("subscription.charged", subscriptionId, "plan_new", planIds[1]);
    await handleRazorpayWebhook(body, sign(body.toString(), "test-webhook"), undefined);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).planId).toBe(planIds[0]);
    expect((await prisma.organizationBillingOperation.findUniqueOrThrow({ where: { razorpaySubscriptionId: subscriptionId } })).status).toBe("reconciliation_required");
    await prisma.organization.update({ where: { id: organizationId }, data: { storageUsedBytes: 0n } });
    await verifyOrganizationCheckout({ organizationId, subscriptionId, paymentId, signature: sign(paymentId + "|" + subscriptionId, "test-checkout") });
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).planId).toBe(planIds[1]);
    expect((await prisma.organizationBillingOperation.findUniqueOrThrow({ where: { razorpaySubscriptionId: subscriptionId } })).status).toBe("completed");
    await deliver("subscription.activated", oldSubscriptionId, "plan_old", planIds[0]);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).planId).toBe(planIds[1]);
  });
  it("serializes ticket and storage reservations at the plan boundary", async () => {
    await prisma.plan.update({ where: { id: planIds[1] }, data: { maxTicketsMonth: 1, storageMb: 1 } });
    const now = new Date();
    await prisma.organization.update({ where: { id: organizationId }, data: {
      planId: planIds[1], monthKey: now.getUTCFullYear() * 100 + now.getUTCMonth() + 1,
      ticketCountMonth: 0, storageUsedBytes: 0n,
    } });
    const tickets = await Promise.allSettled([1, 2].map(() => prisma.$transaction(tx => reserveTicketSlot(organizationId, tx))));
    expect(tickets.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const storage = await Promise.allSettled([1, 2].map(() => reserveStorageBytes(organizationId, 1048576)));
    expect(storage.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    expect(org.ticketCountMonth).toBe(1);
    expect(org.storageUsedBytes).toBe(1048576n);
  });
});
