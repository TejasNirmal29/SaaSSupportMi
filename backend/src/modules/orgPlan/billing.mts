import crypto from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { finalizePublicSignupFromWebhook } from "@/modules/public/signup.mts";
import { amountToRazorpaySubunits, calculateProratedUpgradeAmount } from "./billingMath.mts";
import { calculateSubscriptionTax } from "./subscriptionTax.mts";

const RAZORPAY_API = "https://api.razorpay.com/v1";
const CHECKOUT_TTL_MS = 30 * 60 * 1000;

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new AppError("Razorpay is not configured on the server.", 503);
  }
  return { keyId, keySecret };
}

async function razorpayRequest<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const { keyId, keySecret } = credentials();
  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError("Could not connect to Razorpay. Please try again.", 502);
  }

  const result: any = await response.json().catch(() => null);
  if (!response.ok) {
    const message = String(result?.error?.description ?? "Razorpay could not process this request.")
      .trim().slice(0, 180);
    throw new AppError(message, response.status >= 400 && response.status < 500 ? 422 : 502);
  }
  return result as T;
}

export async function ensureRazorpayPlan(plan: { id: string; code: string; name: string; description: string | null; monthlyPriceInr: number; razorpayPlanId: string | null }) {
  if (plan.monthlyPriceInr < 1) throw new AppError("This plan is not configured for paid subscriptions.", 409);
  if (plan.razorpayPlanId) return plan.razorpayPlanId;

  const remote = await razorpayRequest<{ id?: string }>("/plans", "POST", {
    period: "monthly",
    interval: 1,
    item: {
      name: `SupportMi ${plan.name}`.slice(0, 80),
      amount: plan.monthlyPriceInr * 100,
      currency: "INR",
      ...(plan.description ? { description: plan.description.slice(0, 255) } : {}),
    },
    notes: { supportmi_plan_id: plan.id, supportmi_plan_code: plan.code },
  });
  if (typeof remote?.id !== "string" || !remote.id.startsWith("plan_")) {
    throw new AppError("Razorpay returned an invalid plan reference.", 502);
  }

  await prisma.plan.update({ where: { id: plan.id }, data: { razorpayPlanId: remote.id } });
  return remote.id;
}

export async function ensureRazorpayPlanPrice(plan: { id: string; code: string; name: string; description: string | null }, price: { id: string; amount: unknown; currency: string; billingInterval: string; razorpayPlanId: string | null }) {
  if (price.razorpayPlanId) return price.razorpayPlanId;
  const amount = Number(price.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError("This plan price is not configured for checkout.", 409);
  const remote = await razorpayRequest<{ id?: string }>("/plans", "POST", {
    period: price.billingInterval === "yearly" ? "yearly" : "monthly",
    interval: 1,
    item: {
      name: `SupportMi ${plan.name} ${price.billingInterval}`.slice(0, 80),
      amount: Math.round(amount * (price.currency === "JPY" ? 1 : 100)),
      currency: price.currency,
      ...(plan.description ? { description: plan.description.slice(0, 255) } : {}),
    },
    notes: { supportmi_plan_id: plan.id, supportmi_plan_code: plan.code, billing_interval: price.billingInterval },
  });
  if (typeof remote?.id !== "string" || !remote.id.startsWith("plan_")) throw new AppError("Razorpay returned an invalid plan reference.", 502);
  await prisma.planPrice.update({ where: { id: price.id }, data: { razorpayPlanId: remote.id } });
  return remote.id;
}

export async function ensureTaxedRazorpayPlanPrice(
  plan: { id: string; code: string; name: string; description: string | null },
  price: { id: string; amount: unknown; currency: string; billingInterval: string; razorpayPlanId: string | null },
  country: unknown,
) {
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency: price.currency, country });
  if (tax.taxRateBps === 0) {
    return { razorpayPlanId: await ensureRazorpayPlanPrice(plan, price), ...tax };
  }
  const where = {
    planId_billingInterval_currency_taxJurisdiction_taxRateBps: {
      planId: plan.id, billingInterval: price.billingInterval, currency: price.currency,
      taxJurisdiction: tax.taxJurisdiction, taxRateBps: tax.taxRateBps,
    },
  } as const;
  return prisma.$transaction(async (tx) => {
    const lockKey = `${plan.id}:${price.billingInterval}:${price.currency}:${tax.taxJurisdiction}:${tax.taxRateBps}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const prior = await tx.razorpayTaxPlanMapping.findUnique({ where });
    if (prior && Number(prior.taxableAmount) === tax.taxableAmount && Number(prior.taxAmount) === tax.taxAmount && Number(prior.grossAmount) === tax.grossAmount) {
      return { razorpayPlanId: prior.razorpayPlanId, ...tax };
    }
    const remote = await razorpayRequest<{ id?: string }>("/plans", "POST", {
      period: price.billingInterval === "yearly" ? "yearly" : "monthly", interval: 1,
      item: {
        name: `SupportMi ${plan.name} ${price.billingInterval} incl GST`.slice(0, 80),
        amount: amountToRazorpaySubunits(tax.grossAmount, price.currency),
        currency: price.currency,
        description: `Base ${tax.taxableAmount} ${price.currency}; GST ${tax.taxRateBps / 100}% ${tax.taxAmount} ${price.currency}`.slice(0, 255),
      },
      notes: { supportmi_plan_id: plan.id, billing_interval: price.billingInterval, tax_jurisdiction: tax.taxJurisdiction, tax_rate_bps: String(tax.taxRateBps) },
    });
    if (typeof remote?.id !== "string" || !remote.id.startsWith("plan_")) throw new AppError("Razorpay returned an invalid tax-inclusive plan reference.", 502);
    const mapping = await tx.razorpayTaxPlanMapping.upsert({
      where,
      create: { planId: plan.id, billingInterval: price.billingInterval, currency: price.currency, taxJurisdiction: tax.taxJurisdiction, taxRateBps: tax.taxRateBps, taxableAmount: tax.taxableAmount, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, razorpayPlanId: remote.id },
      update: { taxableAmount: tax.taxableAmount, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, razorpayPlanId: remote.id },
    });
    return { razorpayPlanId: mapping.razorpayPlanId, ...tax };
  });
}

function fromEpoch(value: unknown): Date | null {
  const epoch = Number(value);
  return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : null;
}

export function getRazorpayKeyId() {
  return credentials().keyId;
}

export function verifySubscriptionSignature(paymentId: string, subscriptionId: string, signature: string) {
  const { keySecret } = credentials();
  const expected = crypto.createHmac("sha256", keySecret).update(`${paymentId}|${subscriptionId}`).digest("hex");
  return secureEqualHex(signature, expected);
}

export async function createRazorpaySubscriptionForSignup(input: {
  planId: string; subscriptionId: string; trialDays: number; billingInterval?: string;
}) {
  const now = Math.floor(Date.now() / 1000);
  return razorpayRequest<any>("/subscriptions", "POST", {
    plan_id: input.planId,
    total_count: input.billingInterval === "yearly" ? 100 : 1200,
    quantity: 1,
    customer_notify: true,
    expire_by: now + 30 * 60,
    ...(input.trialDays ? { start_at: now + input.trialDays * 86_400 } : {}),
    notes: { supportmi_signup_id: input.subscriptionId },
  });
}

export async function fetchRazorpaySubscription(subscriptionId: string) {
  return razorpayRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

export async function listRazorpaySubscriptionInvoices(subscriptionId: string) {
  return razorpayRequest<any>(`/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`);
}
export async function getRazorpayPayment(paymentId: string) { return razorpayRequest<any>(`/payments/${encodeURIComponent(paymentId)}`); }

export async function createRazorpayOrder(amount: number, currency: string, receipt: string, notes: Record<string, string>) {
  return razorpayRequest<any>("/orders", "POST", {
    amount: amountToRazorpaySubunits(amount, currency), currency, receipt: receipt.slice(0, 40), notes,
  });
}

export async function updateRazorpaySubscription(subscriptionId: string, planId: string, scheduleChangeAt: "now" | "cycle_end", notes?: Record<string, string>) {
  return razorpayRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, "PATCH", { plan_id: planId, schedule_change_at: scheduleChangeAt, customer_notify: true, ...(notes ? { notes } : {}) });
}

async function fetchRazorpayPayment(paymentId: string) { return razorpayRequest<any>(`/payments/${encodeURIComponent(paymentId)}`); }
async function fetchRazorpayOrder(orderId: string) { return razorpayRequest<any>(`/orders/${encodeURIComponent(orderId)}`); }

export async function verifyOrderSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = credentials();
  const expected = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return secureEqualHex(signature, expected);
}

function secureEqualHex(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

async function queueSubscriptionNotice(tx: any, organizationId: string, subscriptionId: string, event: string, status: string) {
  const templates: Record<string, { subject: string; heading: string; detail: string }> = {
    "subscription.authenticated": { subject: "Subscription authorization received", heading: "Subscription authorized", detail: "Razorpay authorized your SupportMi subscription. Your workspace billing status has been updated." },
    "subscription.charged": { subject: "Subscription payment received", heading: "Payment received", detail: "Razorpay confirmed a payment for your SupportMi subscription." },
    "subscription.halted": { subject: "Subscription payment needs attention", heading: "Payment needs attention", detail: "Razorpay could not collect a subscription payment. Please update your payment method or contact your organization administrator." },
    "subscription.cancelled": { subject: "Subscription cancellation confirmed", heading: "Subscription cancelled", detail: "Your SupportMi subscription was cancelled. Access follows the remaining paid period, if any." },
    "subscription.expired": { subject: "Subscription period ended", heading: "Subscription ended", detail: "Your SupportMi subscription period ended. Visit Billing to renew or choose an available plan." },
  };
  const message = templates[event];
  if (!message) return;
  const users = await tx.user.findMany({ where: { organizationId, role: "ORG_ADMIN", isActive: true }, select: { email: true } });
  const recipients = users.map((user: { email: string }) => user.email).filter(Boolean);
  if (!recipients.length) return;
  await tx.subscriptionEmailOutbox.upsert({
    where: { dedupeKey: `${subscriptionId}:${event}` },
    create: { dedupeKey: `${subscriptionId}:${event}`, organizationId, emailType: event, payload: { ...message, recipients, status } },
    update: {},
  });
}

export async function listBillablePlans() {
  return prisma.plan.findMany({
    where: { isActive: true, monthlyPriceInr: { gt: 0 }, code: { not: "ENTERPRISE" } },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: {
      id: true, code: true, name: true, description: true, monthlyPriceInr: true, sortOrder: true,
      trialDays: true, maxAgents: true, maxOrgAdmins: true, maxTicketsMonth: true,
      maxContacts: true, storageMb: true, featureTicketing: true,
      featureAssignAgents: true, featureEmailNotifications: true, featureAuditLogs: true,
      featureRbac: true, featureReports: true, featureSla: true, featureMfa: true,
      featureMultiBranch: true, featureLiveChat: true,
      prices: { select: { id: true, billingInterval: true, currency: true, amount: true } },
    },
  });
}

export async function getOrganizationBilling(organizationId: string) {
  const [organization, subscription, operations] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, include: { plan: true, users: { where: { role: "ORG_ADMIN", isActive: true }, select: { name: true, email: true, phone: true }, take: 1 } } }),
    prisma.organizationSubscription.findFirst({
      where: { organizationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { plan: true },
    }),
    prisma.organizationBillingOperation.findMany({ where: { organizationId, status: { in: ["pending", "authorized"] } }, include: { targetPlan: true }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);
  const invoices = subscription && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? await listRazorpaySubscriptionInvoices(subscription.razorpaySubscriptionId).catch(() => ({ items: [] })) : { items: [] };
  return {
    assignedPlan: { id: organization.plan.id, code: organization.plan.code, name: organization.plan.name, monthlyPriceInr: organization.plan.monthlyPriceInr, sortOrder: organization.plan.sortOrder },
    subscription: subscription ? {
      status: subscription.status,
      plan: { id: subscription.plan.id, code: subscription.plan.code, name: subscription.plan.name },
      razorpaySubscriptionId: subscription.razorpaySubscriptionId,
      keyId: process.env.RAZORPAY_KEY_ID?.trim() || null,
      trialEndsAt: subscription.trialEndsAt,
      currentStart: subscription.currentStart,
      currentEnd: subscription.currentEnd,
      cancelAtCycleEnd: subscription.cancelAtCycleEnd,
      checkoutExpiresAt: subscription.checkoutExpiresAt,
      currency: subscription.currency,
      billingInterval: subscription.billingInterval,
      price: Number(subscription.price),
      taxableAmount: Number(subscription.taxableAmount),
      taxRateBps: subscription.taxRateBps,
      taxAmount: Number(subscription.taxAmount),
      grossAmount: Number(subscription.grossAmount),
      taxJurisdiction: subscription.taxJurisdiction,
      paymentMethod: subscription.paymentMethod,
      cardLast4: subscription.cardLast4,
      cardNetwork: subscription.cardNetwork,
      lastPaymentId: subscription.lastPaymentId,
      customer: organization.users[0] ?? null,
    } : null,
    invoices: (invoices?.items ?? []).map((invoice: any) => {
      const currency = invoice.currency ?? subscription?.currency ?? "INR";
      const amount = Number(invoice.amount ?? 0) / (currency === "JPY" ? 1 : 100);
      const matchedTaxSnapshot = subscription && currency === subscription.currency && amount === Number(subscription.grossAmount);
      return {
        id: invoice.id, invoiceNumber: invoice.invoice_number, status: invoice.status, amount,
        taxableAmount: matchedTaxSnapshot ? Number(subscription.taxableAmount) : amount,
        taxRateBps: matchedTaxSnapshot ? subscription.taxRateBps : 0,
        taxAmount: matchedTaxSnapshot ? Number(subscription.taxAmount) : 0,
        taxJurisdiction: matchedTaxSnapshot ? subscription.taxJurisdiction : "UNKNOWN",
        taxCollected: Boolean(matchedTaxSnapshot && Number(subscription.taxAmount) > 0),
        currency, issuedAt: fromEpoch(invoice.issued_at), paidAt: fromEpoch(invoice.paid_at),
        shortUrl: invoice.short_url, description: invoice.description,
      };
    }),
    operations: operations.map((item) => ({ id: item.id, operation: item.operation, status: item.status, planName: item.targetPlan?.name, currency: item.currency, billingInterval: item.billingInterval, amount: Number(item.amount), startAt: item.startAt, expiresAt: item.expiresAt })),
  };
}

export async function verifyPaymentMethodUpdate(input: { organizationId: string; paymentId: string; subscriptionId: string; signature: string }) {
  if (!verifySubscriptionSignature(input.paymentId, input.subscriptionId, input.signature)) throw new AppError("Razorpay could not verify the payment method update.", 400);
  const local = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: input.subscriptionId } });
  if (!local || local.organizationId !== input.organizationId) throw new AppError("This subscription is not linked to your organization.", 403);
  const payment = await getRazorpayPayment(input.paymentId);
  if (payment?.subscription_id && payment.subscription_id !== input.subscriptionId) throw new AppError("The payment method update belongs to another subscription.", 400);
  const updated = await prisma.organizationSubscription.update({ where: { id: local.id }, data: {
    lastPaymentId: input.paymentId,
    paymentMethod: payment?.method ?? local.paymentMethod,
    cardLast4: payment?.card?.last4 ?? local.cardLast4,
    cardNetwork: payment?.card?.network ?? local.cardNetwork,
  } });
  return { success: true, paymentMethod: updated.paymentMethod, cardLast4: updated.cardLast4, cardNetwork: updated.cardNetwork };
}

export async function startOrganizationCheckout(organizationId: string, actorId: string, planCode: string, currency = "INR", billingInterval = "monthly", operation = "start") {
  const [organization, plan, latest, priorTrial] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, include: { users: { where: { id: actorId }, select: { name: true, email: true, phone: true }, take: 1 } } }),
    prisma.plan.findFirst({ where: { code: { equals: planCode.toUpperCase(), not: "ENTERPRISE" }, isActive: true, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } }),
    prisma.organizationSubscription.findFirst({
      where: { organizationId, trialEndsAt: { not: null }, status: { notIn: ["created", "failed"] } },
      select: { id: true },
    }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);
  if (!plan) throw new AppError("The selected plan is unavailable.", 404);
  const price = plan.prices[0];
  if (!price || Number(price.amount) < 1) throw new AppError(`The selected ${currency} ${billingInterval} plan price is not configured for online billing.`, 409);
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });

  if (latest?.status === "created" && latest.checkoutExpiresAt && latest.checkoutExpiresAt > new Date() && latest.planId === plan.id && latest.currency === currency && latest.billingInterval === billingInterval) {
    if (Number(latest.taxableAmount) !== tax.taxableAmount || latest.taxRateBps !== tax.taxRateBps || Number(latest.grossAmount) !== tax.grossAmount || latest.taxJurisdiction !== tax.taxJurisdiction) {
      throw new AppError("A checkout is already open with the previous billing tax details. Finish or close it before starting a new authorization.", 409);
    }
    const prefill = organization.users[0];
    return { subscriptionId: latest.razorpaySubscriptionId, keyId: getRazorpayKeyId(), plan: { id: plan.id, code: plan.code, name: plan.name, price: Number(price.amount), taxableAmount: Number(latest.taxableAmount), taxRateBps: latest.taxRateBps, taxAmount: Number(latest.taxAmount), grossAmount: Number(latest.grossAmount), taxJurisdiction: latest.taxJurisdiction, currency, billingInterval }, trialDays: latest.trialEndsAt && latest.trialEndsAt > new Date() ? plan.trialDays : 0, prefill: prefill ? { name: prefill.name, email: prefill.email, contact: prefill.phone } : undefined };
  }
  if (latest?.status === "created" && latest.checkoutExpiresAt && latest.checkoutExpiresAt <= new Date()) await prisma.organizationSubscription.update({ where: { id: latest.id }, data: { status: "expired" } });

  const now = new Date();
  const hasAccessThroughCurrentSubscription = latest &&
    ["authenticated", "active", "trialing", "pending", "halted", "paused", "cancelled", "completed"].includes(latest.status) &&
    ((latest.trialEndsAt && latest.trialEndsAt > now) || (latest.currentEnd && latest.currentEnd > now));
  if (hasAccessThroughCurrentSubscription) {
    throw new AppError("Your current subscription is still active. You can start a new plan after its access period ends.", 409);
  }

  const taxedPlan = await ensureTaxedRazorpayPlanPrice(plan, price, organization.billingCountry);
  const razorpayPlanId = taxedPlan.razorpayPlanId;
  const trialDays = priorTrial ? 0 : plan.trialDays;
  const nowEpoch = Math.floor(Date.now() / 1000);
  const trialEndsAt = trialDays ? new Date(Date.now() + trialDays * 86_400_000) : null;
  const remote = await razorpayRequest<any>("/subscriptions", "POST", {
    plan_id: razorpayPlanId,
    total_count: billingInterval === "yearly" ? 100 : 1200,
    quantity: 1,
    customer_notify: true,
    expire_by: nowEpoch + Math.floor(CHECKOUT_TTL_MS / 1000),
    ...(trialDays ? { start_at: nowEpoch + trialDays * 86_400 } : {}),
    notes: { supportmi_organization_id: organization.id, supportmi_plan_id: plan.id, supportmi_operation: operation },
  });
  if (typeof remote?.id !== "string" || !remote.id.startsWith("sub_")) {
    throw new AppError("Razorpay returned an invalid subscription reference.", 502);
  }

  await prisma.organizationSubscription.create({
    data: {
      organizationId,
      planId: plan.id,
      razorpaySubscriptionId: remote.id,
      razorpayPlanId,
      currency,
      billingInterval,
      price: price.amount,
      ...{ taxableAmount: taxedPlan.taxableAmount, taxRateBps: taxedPlan.taxRateBps, taxAmount: taxedPlan.taxAmount, grossAmount: taxedPlan.grossAmount, taxJurisdiction: taxedPlan.taxJurisdiction },
      status: String(remote.status ?? "created"),
      trialEndsAt,
      checkoutExpiresAt: new Date(Date.now() + CHECKOUT_TTL_MS),
    },
  });

  const prefill = organization.users[0];
  return {
    subscriptionId: remote.id,
    keyId: credentials().keyId,
    plan: { id: plan.id, code: plan.code, name: plan.name, price: Number(price.amount), ...taxedPlan, currency, billingInterval },
    trialDays,
    prefill: prefill ? { name: prefill.name, email: prefill.email, contact: prefill.phone } : undefined,
  };
}

export async function verifyOrganizationCheckout(input: {
  organizationId: string; paymentId: string; subscriptionId: string; signature: string;
}) {
  if (!verifySubscriptionSignature(input.paymentId, input.subscriptionId, input.signature)) {
    throw new AppError("Razorpay could not verify the subscription authorization.", 400);
  }

  const local = await prisma.organizationSubscription.findUnique({
    where: { razorpaySubscriptionId: input.subscriptionId }, include: { plan: true },
  });
  if (!local || local.organizationId !== input.organizationId) throw new AppError("Subscription checkout was not found for this organization.", 404);
  if (local.checkoutExpiresAt && local.checkoutExpiresAt < new Date() && local.status === "created") throw new AppError("This checkout expired. Start again from Billing.", 410);
  if (local.status !== "created" && local.lastPaymentId === input.paymentId) return { status: local.status, planName: local.plan.name, trialEndsAt: local.trialEndsAt };

  const remote = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(input.subscriptionId)}`);
  if (remote.id !== local.razorpaySubscriptionId || remote.plan_id !== local.razorpayPlanId ||
      remote.notes?.supportmi_organization_id !== input.organizationId || remote.notes?.supportmi_plan_id !== local.planId) {
    throw new AppError("The Razorpay subscription does not match this checkout.", 400);
  }
  if (!["authenticated", "active"].includes(String(remote.status))) {
    throw new AppError("Razorpay has not authorized this subscription yet. Complete payment authorization and try again.", 409);
  }

  const now = new Date();
  const trialing = local.trialEndsAt && local.trialEndsAt > now;
  await prisma.$transaction([
    prisma.organizationSubscription.update({
      where: { id: local.id },
      data: {
        status: trialing ? "trialing" : String(remote.status),
        currentStart: fromEpoch(remote.current_start),
        currentEnd: fromEpoch(remote.current_end),
        cancelAtCycleEnd: Boolean(remote.cancel_at_cycle_end),
        lastPaymentId: input.paymentId,
        paymentMethod: remote.payment_method ?? local.paymentMethod,
        checkoutExpiresAt: null,
      },
    }),
    prisma.organization.update({ where: { id: input.organizationId }, data: { planId: local.planId } }),
  ]);
  return { status: trialing ? "trialing" : String(remote.status), planName: local.plan.name, trialEndsAt: local.trialEndsAt };
}

export async function cancelOrganizationSubscription(organizationId: string) {
  const local = await prisma.organizationSubscription.findFirst({
    where: { organizationId, status: { in: ["active", "authenticated", "trialing", "pending", "halted"] } },
    orderBy: { createdAt: "desc" },
  });
  if (!local) throw new AppError("No active subscription was found.", 404);
  const remote = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(local.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: true });
  const updated = await prisma.organizationSubscription.update({
    where: { id: local.id },
    data: {
      status: String(remote.status ?? local.status),
      cancelAtCycleEnd: Boolean(remote.cancel_at_cycle_end ?? true),
      currentStart: fromEpoch(remote.current_start) ?? local.currentStart,
      currentEnd: fromEpoch(remote.current_end) ?? local.currentEnd,
    },
  });
  return { status: updated.status, cancelAtCycleEnd: updated.cancelAtCycleEnd, currentEnd: updated.currentEnd };
}

async function persistChargedTaxSnapshot(tx: any, subscriptionRow: any, payload: any, eventId: string, eventAt: Date) {
  const payment = payload?.payload?.payment?.entity;
  const amountSubunits = Number(payment?.amount ?? payload?.payload?.invoice?.entity?.amount);
  if (!Number.isFinite(amountSubunits) || amountSubunits <= 0) return;
  const scale = subscriptionRow.currency === "JPY" ? 1 : 100;
  const amountCharged = amountSubunits / scale;
  const grossSubunits = amountToRazorpaySubunits(Number(subscriptionRow.grossAmount), subscriptionRow.currency);
  try {
    await tx.organizationSubscriptionCharge.create({ data: {
      razorpayEventId: eventId,
      razorpayPaymentId: payment?.id ?? subscriptionRow.lastPaymentId ?? undefined,
      organizationSubscriptionId: subscriptionRow.id,
      organizationId: subscriptionRow.organizationId,
      currency: payment?.currency ?? subscriptionRow.currency,
      taxJurisdiction: subscriptionRow.taxJurisdiction,
      taxRateBps: subscriptionRow.taxRateBps,
      taxableAmount: subscriptionRow.taxableAmount,
      taxAmount: subscriptionRow.taxAmount,
      grossAmount: subscriptionRow.grossAmount,
      amountCharged,
      taxCollected: (payment?.currency ?? subscriptionRow.currency) === subscriptionRow.currency && amountSubunits === grossSubunits && Number(subscriptionRow.taxAmount) > 0,
      chargedAt: eventAt,
    } });
  } catch (error: any) {
    if (error?.code !== "P2002") throw error;
  }
}

async function createDeferredSubscription(organizationId: string, actorId: string, planCode: string, currency: string, billingInterval: string, operation: "renewal" | "scheduled_plan_change") {
  const [organization, current, target] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, include: { users: { where: { id: actorId }, select: { name: true, email: true, phone: true }, take: 1 } } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } }),
    prisma.plan.findFirst({ where: { code: { equals: planCode.toUpperCase(), not: "ENTERPRISE" }, isActive: true, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } }),
  ]);
  if (!organization || !current) throw new AppError("An existing organization subscription is required for this action.", 409);
  if (!target?.prices[0]) throw new AppError("This plan price is not configured for the selected currency and billing period.", 409);
  if (operation === "renewal" && (current.planId !== target.id || current.currency !== currency || current.billingInterval !== billingInterval)) {
    throw new AppError("Renewal must use your current plan, currency, and billing period.", 409);
  }
  const now = new Date();
  if (operation === "renewal" && current.currentEnd && current.currentEnd <= now && current.status !== "expired" && current.status !== "cancelled") {
    throw new AppError("The current billing period is still active.", 409);
  }
  const price = target.prices[0];
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });
  const existing = await prisma.organizationBillingOperation.findFirst({ where: { organizationId, operation, OR: [{ status: "pending", expiresAt: { gt: now } }, { status: "authorized", startAt: { gt: now } }] }, orderBy: { createdAt: "desc" } });
  if (existing?.razorpaySubscriptionId) {
    if (Number(existing.taxableAmount) !== tax.taxableAmount || existing.taxRateBps !== tax.taxRateBps || Number(existing.grossAmount) !== tax.grossAmount || existing.taxJurisdiction !== tax.taxJurisdiction) {
      throw new AppError("A renewal or plan-change checkout is already open with the previous billing tax details. Finish or cancel it before starting another.", 409);
    }
    return { operationId: existing.id, subscriptionId: existing.razorpaySubscriptionId, keyId: getRazorpayKeyId(), plan: { id: target.id, code: target.code, name: target.name, price: Number(target.prices[0].amount), taxableAmount: Number(existing.taxableAmount), taxRateBps: existing.taxRateBps, taxAmount: Number(existing.taxAmount), grossAmount: Number(existing.grossAmount), taxJurisdiction: existing.taxJurisdiction, currency, billingInterval }, startAt: existing.startAt, prefill: organization.users[0], authorized: existing.status === "authorized" };
  }
  const taxedPlan = await ensureTaxedRazorpayPlanPrice(target, price, organization.billingCountry);
  const planId = taxedPlan.razorpayPlanId;
  const startsAt = current.currentEnd && current.currentEnd > now ? current.currentEnd : now;
  const operationRow = await prisma.organizationBillingOperation.create({ data: {
    organizationId, operation, status: "creating", sourceSubscriptionId: current.razorpaySubscriptionId,
    targetPlanId: target.id, currency, billingInterval, amount: tax.grossAmount, taxableAmount: tax.taxableAmount, taxRateBps: tax.taxRateBps, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, taxJurisdiction: tax.taxJurisdiction, startAt: startsAt,
    expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS), razorpayPlanId: planId,
  } });
  try {
    const remote = await razorpayRequest<any>("/subscriptions", "POST", {
      plan_id: planId, total_count: billingInterval === "yearly" ? 100 : 1200, quantity: 1,
      customer_notify: true, expire_by: Math.floor(Date.now() / 1000) + Math.floor(CHECKOUT_TTL_MS / 1000),
      ...(startsAt.getTime() > Date.now() + 120_000 ? { start_at: Math.floor(startsAt.getTime() / 1000) } : {}),
      notes: { supportmi_organization_id: organization.id, supportmi_plan_id: target.id, supportmi_operation_id: operationRow.id, supportmi_operation: operation },
    });
    if (typeof remote?.id !== "string" || !remote.id.startsWith("sub_")) throw new AppError("Razorpay returned an invalid subscription reference.", 502);
    await prisma.organizationBillingOperation.update({ where: { id: operationRow.id }, data: { status: "pending", razorpaySubscriptionId: remote.id } });
    return { operationId: operationRow.id, subscriptionId: remote.id, keyId: getRazorpayKeyId(), plan: { id: target.id, code: target.code, name: target.name, price: Number(price.amount), ...taxedPlan, currency, billingInterval }, startAt: startsAt, prefill: organization.users[0] };
  } catch (error) {
    await prisma.organizationBillingOperation.update({ where: { id: operationRow.id }, data: { status: "failed" } });
    throw error;
  }
}

export async function startOrganizationRenewal(organizationId: string, actorId: string) {
  const current = await prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } });
  if (!current) throw new AppError("There is no subscription to renew.", 409);
  const ended = current.currentEnd ? current.currentEnd <= new Date() : ["expired", "cancelled", "completed"].includes(current.status);
  if (!ended && !current.cancelAtCycleEnd) throw new AppError("Renewal checkout is available when your subscription is ending or has ended.", 409);
  return createDeferredSubscription(organizationId, actorId, (await prisma.plan.findUniqueOrThrow({ where: { id: current.planId } })).code, current.currency, current.billingInterval, "renewal");
}

export async function startOrganizationPlanChange(organizationId: string, actorId: string, planCode: string, currency: string, billingInterval: string, mode: "now" | "renewal") {
  const [current, organization] = await Promise.all([
    prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" }, include: { plan: true } }),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { billingCountry: true } }),
  ]);
  if (!current) throw new AppError("Start a subscription before changing plans.", 409);
  if (!organization) throw new AppError("Organization not found", 404);
  const target = await prisma.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true } });
  if (!target || target.code === "ENTERPRISE") throw new AppError("Enterprise subscriptions require a custom quote.", 409);
  if (target.sortOrder <= current.plan.sortOrder) throw new AppError("Plan changes must move to a higher plan. Contact support for other changes.", 409);
  if (mode === "renewal" && !current.currentEnd) throw new AppError("A renewal date is not available for this subscription. Contact support before scheduling a plan change.", 409);
  if (mode === "now" && (currency !== current.currency || billingInterval !== current.billingInterval)) throw new AppError("Changing currency or billing period takes effect at renewal.", 409);
  if (mode === "now") {
    const price = await prisma.planPrice.findUnique({ where: { planId_billingInterval_currency: { planId: target.id, billingInterval, currency } } });
    if (!price) throw new AppError("This plan price is not configured for your currency and billing period.", 409);
    const targetTax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });
    if (!current.currentStart || !current.currentEnd || current.currentEnd <= new Date()) throw new AppError("Immediate upgrades require an active billing period.", 409);
    const remote = await fetchRazorpaySubscription(current.razorpaySubscriptionId);
    if (!remote || !["active", "authenticated"].includes(String(remote.status)) || remote.cancel_at_cycle_end || current.cancelAtCycleEnd) throw new AppError("Immediate upgrades require an active subscription that is not scheduled to end.", 409);
    const payment = current.lastPaymentId ? await getRazorpayPayment(current.lastPaymentId).catch(() => null) : null;
    if (payment?.method !== "card" || payment.international === false) throw new AppError("Razorpay does not support an in-place immediate upgrade for this payment method. Schedule the change at renewal instead.", 409);
    const amount = calculateProratedUpgradeAmount({ currentPrice: Number(current.grossAmount || current.price), targetPrice: targetTax.grossAmount, currentStart: current.currentStart, currentEnd: current.currentEnd, currency });
    if (Number(price.amount) <= Number(current.price) || amount <= 0) throw new AppError("Immediate upgrade requires a higher price and a billable remaining period. Schedule the change at renewal instead.", 409);
    const taxedPlan = await ensureTaxedRazorpayPlanPrice(target, price, organization.billingCountry);
    const razorpayPlanId = taxedPlan.razorpayPlanId;
    const basePart = calculateProratedUpgradeAmount({ currentPrice: Number(current.taxableAmount || current.price), targetPrice: targetTax.taxableAmount, currentStart: current.currentStart, currentEnd: current.currentEnd, currency });
    const taxPart = Math.max(0, amount - basePart);
    const row = await prisma.organizationBillingOperation.create({ data: {
      organizationId, operation: "upgrade_now", status: "creating", sourceSubscriptionId: current.razorpaySubscriptionId,
      targetPlanId: target.id, currency, billingInterval, amount, taxableAmount: basePart, taxRateBps: targetTax.taxRateBps, taxAmount: taxPart, grossAmount: amount, taxJurisdiction: targetTax.taxJurisdiction, startAt: new Date(), expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS),
      razorpayPlanId,
    } });
    try {
      let updated;
      try { updated = await updateRazorpaySubscription(current.razorpaySubscriptionId, razorpayPlanId, "now", { supportmi_organization_id: organizationId, supportmi_plan_id: target.id }); }
      catch (error) {
        updated = await fetchRazorpaySubscription(current.razorpaySubscriptionId).catch(() => null);
        if (updated?.plan_id !== razorpayPlanId) throw error;
      }
      if (updated?.plan_id !== razorpayPlanId) updated = await fetchRazorpaySubscription(current.razorpaySubscriptionId);
      if (updated?.plan_id !== razorpayPlanId) throw new AppError("Razorpay did not confirm the immediate plan update.", 502);
      await prisma.$transaction([
        prisma.organizationBillingOperation.update({ where: { id: row.id }, data: { status: "completed" } }),
        prisma.organizationSubscription.update({ where: { id: current.id }, data: { planId: target.id, razorpayPlanId, price: price.amount, taxableAmount: targetTax.taxableAmount, taxRateBps: targetTax.taxRateBps, taxAmount: targetTax.taxAmount, grossAmount: targetTax.grossAmount, taxJurisdiction: targetTax.taxJurisdiction, currentStart: fromEpoch(updated.current_start) ?? current.currentStart, currentEnd: fromEpoch(updated.current_end) ?? current.currentEnd } }),
        prisma.organization.update({ where: { id: organizationId }, data: { planId: target.id } }),
      ]);
      return { operationId: row.id, appliedNow: true, proratedAmount: amount, currency, plan: { id: target.id, code: target.code, name: target.name } };
    } catch (error) {
      await prisma.organizationBillingOperation.update({ where: { id: row.id }, data: { status: "failed" } });
      throw error;
    }
  }
  // A currency or interval change, or an upgrade scheduled at renewal, uses a replacement mandate that starts at the current period boundary.
  return createDeferredSubscription(organizationId, actorId, planCode, currency, billingInterval, "scheduled_plan_change");
}

export async function verifyImmediatePlanUpgrade(input: { organizationId: string; operationId: string; orderId: string; paymentId: string; signature: string }) {
  if (!await verifyOrderSignature(input.orderId, input.paymentId, input.signature)) throw new AppError("Razorpay could not verify the upgrade payment.", 400);
  const operation = await prisma.organizationBillingOperation.findUnique({ where: { id: input.operationId }, include: { targetPlan: true } });
  if (!operation || operation.organizationId !== input.organizationId || operation.razorpayOrderId !== input.orderId || operation.operation !== "upgrade_now") throw new AppError("Upgrade payment was not found.", 404);
  if (operation.status === "completed") return { status: "completed", planName: operation.targetPlan?.name };
  if (operation.expiresAt && operation.expiresAt < new Date()) throw new AppError("This upgrade checkout expired.", 410);
  const [order, payment, source] = await Promise.all([fetchRazorpayOrder(input.orderId), fetchRazorpayPayment(input.paymentId), prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId! } })]);
  if (!source || source.organizationId !== input.organizationId || order.receipt !== operation.id || payment.order_id !== input.orderId || payment.status !== "captured" || Number(order.amount) !== amountToRazorpaySubunits(Number(operation.amount), operation.currency) || order.currency !== operation.currency) throw new AppError("The captured upgrade payment does not match this operation.", 400);
  if (!operation.razorpayPlanId || !operation.targetPlanId) throw new AppError("The target plan billing price is not ready.", 409);
  await updateRazorpaySubscription(source.razorpaySubscriptionId, operation.razorpayPlanId, "now", { supportmi_organization_id: input.organizationId, supportmi_plan_id: operation.targetPlanId });
  await prisma.$transaction([
    prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "completed", paymentId: input.paymentId } }),
    prisma.organizationSubscription.update({ where: { id: source.id }, data: { planId: operation.targetPlanId, razorpayPlanId: operation.razorpayPlanId, price: operation.amount, lastPaymentId: input.paymentId } }),
    prisma.organization.update({ where: { id: input.organizationId }, data: { planId: operation.targetPlanId } }),
  ]);
  return { status: "completed", planName: operation.targetPlan?.name };
}

export async function cancelScheduledOrganizationPlanChange(organizationId: string) {
  const operation = await prisma.organizationBillingOperation.findFirst({ where: { organizationId, operation: "scheduled_plan_change", status: { in: ["pending", "authorized"] } }, orderBy: { createdAt: "desc" } });
  if (!operation) throw new AppError("There is no scheduled plan change to cancel.", 404);
  if (operation.razorpaySubscriptionId) await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
  if (operation.sourceSubscriptionId) {
    try { await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/resume`, "POST", { resume_at: "now" }); }
    catch (error) {
      const remote = await fetchRazorpaySubscription(operation.sourceSubscriptionId).catch(() => null);
      if (!remote || remote.cancel_at_cycle_end) throw error;
    }
    await prisma.organizationSubscription.updateMany({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId }, data: { cancelAtCycleEnd: false } });
  }
  await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "cancelled" } });
  return { cancelled: true };
}

export async function verifyBillingOperation(input: { organizationId: string; operationId: string; paymentId: string; subscriptionId: string; signature: string }) {
  if (!verifySubscriptionSignature(input.paymentId, input.subscriptionId, input.signature)) throw new AppError("Razorpay could not verify this subscription authorization.", 400);
  const operation = await prisma.organizationBillingOperation.findUnique({ where: { id: input.operationId }, include: { targetPlan: true } });
  if (!operation || operation.organizationId !== input.organizationId || operation.razorpaySubscriptionId !== input.subscriptionId) throw new AppError("Billing operation was not found.", 404);
  if (operation.status === "authorized") return { status: operation.status, startAt: operation.startAt };
  if (operation.expiresAt && operation.expiresAt < new Date()) throw new AppError("This checkout expired. Start again from Billing.", 410);
  const remote = await fetchRazorpaySubscription(input.subscriptionId);
  if (remote.notes?.supportmi_operation_id !== operation.id || remote.plan_id !== operation.razorpayPlanId) throw new AppError("Razorpay subscription does not match this billing operation.", 400);
  if (!["authenticated", "active"].includes(String(remote.status))) throw new AppError("Razorpay has not authorized this subscription yet.", 409);
  if (operation.operation === "scheduled_plan_change" && operation.sourceSubscriptionId && operation.startAt && operation.startAt > new Date()) {
    await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: true });
    await prisma.organizationSubscription.updateMany({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId }, data: { cancelAtCycleEnd: true } });
  }
  await prisma.$transaction(async (tx) => {
    await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "authorized", paymentId: input.paymentId } });
    if (operation.targetPlanId && (!operation.startAt || operation.startAt <= new Date())) {
      const existing = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: input.subscriptionId } });
      if (!existing) await tx.organizationSubscription.create({ data: {
        organizationId: operation.organizationId, planId: operation.targetPlanId, razorpaySubscriptionId: input.subscriptionId,
        razorpayPlanId: operation.razorpayPlanId ?? "", currency: operation.currency, billingInterval: operation.billingInterval,
      price: operation.taxableAmount, taxableAmount: operation.taxableAmount, taxRateBps: operation.taxRateBps,
      taxAmount: operation.taxAmount, grossAmount: operation.grossAmount, taxJurisdiction: operation.taxJurisdiction,
      status: String(remote.status), currentStart: fromEpoch(remote.current_start) ?? operation.startAt,
        currentEnd: fromEpoch(remote.current_end), lastPaymentId: input.paymentId, paymentMethod: remote.payment_method ?? null,
        cancelAtCycleEnd: Boolean(remote.cancel_at_cycle_end),
      } });
      await tx.organization.update({ where: { id: operation.organizationId }, data: { planId: operation.targetPlanId } });
    }
  });
  return { status: "authorized", startAt: operation.startAt, planName: operation.targetPlan?.name };
}

export async function handleRazorpayWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventHeader: string | undefined) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) throw new AppError("Razorpay webhook secret is not configured.", 503);
  if (!rawBody?.length || !signature) throw new AppError("Invalid Razorpay webhook request.", 400);
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  if (!secureEqualHex(signature, expected)) throw new AppError("Invalid Razorpay webhook signature.", 400);

  let payload: any;
  try { payload = JSON.parse(rawBody.toString("utf8")); }
  catch { throw new AppError("Invalid Razorpay webhook payload.", 400); }
  const event = String(payload?.event ?? "");
  const subscription = payload?.payload?.subscription?.entity;
  if (!event || !subscription?.id) return { received: true, ignored: true };
  const eventId = String(eventHeader ?? crypto.createHash("sha256").update(rawBody).digest("hex"));
  const statusByEvent: Record<string, string> = {
    "subscription.authenticated": "authenticated",
    "subscription.activated": "active",
    "subscription.charged": "active",
    "subscription.resumed": "active",
    "subscription.pending": "pending",
    "subscription.halted": "halted",
    "subscription.paused": "paused",
    "subscription.cancelled": "cancelled",
    "subscription.completed": "completed",
    "subscription.expired": "expired",
  };
  const status = statusByEvent[event] ?? String(subscription.status ?? "unknown");
  const eventAt = fromEpoch(payload?.created_at) ?? new Date();

  if (["subscription.authenticated", "subscription.activated", "subscription.charged"].includes(event)) {
    await finalizePublicSignupFromWebhook(subscription);
  }

  await prisma.$transaction(async (tx) => {
    const alreadyProcessed = await tx.razorpayWebhookEvent.findUnique({ where: { id: eventId } });
    if (alreadyProcessed) return;
    await tx.razorpayWebhookEvent.create({ data: { id: eventId, event } });
    const operation = await tx.organizationBillingOperation.findUnique({ where: { razorpaySubscriptionId: subscription.id }, include: { targetPlan: true } });
    if (operation) {
      if (operation.lastWebhookAt && operation.lastWebhookAt > eventAt) return;
      if (subscription.plan_id !== operation.razorpayPlanId || subscription.notes?.supportmi_operation_id !== operation.id || subscription.notes?.supportmi_organization_id !== operation.organizationId) return;
      const activated = ["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.resumed"].includes(event);
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: status === "cancelled" || status === "expired" || status === "completed" ? status : activated ? "authorized" : status, lastWebhookAt: eventAt, paymentId: subscription.payment_id ?? undefined } });
      if (activated && operation.targetPlanId) {
        const effective = !operation.startAt || operation.startAt <= new Date();
        if (!effective) {
          await queueSubscriptionNotice(tx, operation.organizationId, subscription.id, event, status);
          return;
        }
        const sub = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
        const data = {
          organizationId: operation.organizationId, planId: operation.targetPlanId, razorpaySubscriptionId: subscription.id,
          razorpayPlanId: operation.razorpayPlanId ?? "", currency: operation.currency, billingInterval: operation.billingInterval,
          price: operation.taxableAmount, taxableAmount: operation.taxableAmount, taxRateBps: operation.taxRateBps,
          taxAmount: operation.taxAmount, grossAmount: operation.grossAmount, taxJurisdiction: operation.taxJurisdiction,
          status, currentStart: fromEpoch(subscription.current_start) ?? operation.startAt,
          currentEnd: fromEpoch(subscription.current_end), lastPaymentId: subscription.payment_id ?? null,
          cancelAtCycleEnd: Boolean(subscription.cancel_at_cycle_end), lastWebhookAt: eventAt,
        };
        if (!sub) await tx.organizationSubscription.create({ data });
        else await tx.organizationSubscription.update({ where: { id: sub.id }, data: { planId: operation.targetPlanId, razorpayPlanId: operation.razorpayPlanId ?? sub.razorpayPlanId, price: operation.taxableAmount, taxableAmount: operation.taxableAmount, taxRateBps: operation.taxRateBps, taxAmount: operation.taxAmount, grossAmount: operation.grossAmount, taxJurisdiction: operation.taxJurisdiction, status, currentStart: data.currentStart, currentEnd: data.currentEnd, lastPaymentId: data.lastPaymentId, cancelAtCycleEnd: data.cancelAtCycleEnd, lastWebhookAt: eventAt } });
        if (event === "subscription.charged") {
          const chargedRow = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
          if (chargedRow) await persistChargedTaxSnapshot(tx, chargedRow, payload, eventId, eventAt);
        }
        await tx.organization.update({ where: { id: operation.organizationId }, data: { planId: operation.targetPlanId } });
      }
      await queueSubscriptionNotice(tx, operation.organizationId, subscription.id, event, status);
      return;
    }
    const local = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
    if (!local) return;
    if (subscription.plan_id !== local.razorpayPlanId ||
        subscription.notes?.supportmi_organization_id !== local.organizationId ||
        subscription.notes?.supportmi_plan_id !== local.planId) return;
    if (local.lastWebhookAt && local.lastWebhookAt > eventAt) return;
    await tx.organizationSubscription.update({
      where: { id: local.id },
      data: {
        status,
        currentStart: fromEpoch(subscription.current_start) ?? local.currentStart,
        currentEnd: fromEpoch(subscription.current_end) ?? local.currentEnd,
        cancelAtCycleEnd: Boolean(subscription.cancel_at_cycle_end),
        lastPaymentId: subscription.payment_id ?? local.lastPaymentId,
        paymentMethod: subscription.payment_method ?? local.paymentMethod,
        lastWebhookAt: eventAt,
      },
    });
    if (event === "subscription.charged") {
      const chargedRow = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
      if (chargedRow) await persistChargedTaxSnapshot(tx, chargedRow, payload, eventId, eventAt);
    }
    if (["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.resumed"].includes(event)) {
      await tx.organization.update({ where: { id: local.organizationId }, data: { planId: local.planId } });
    }
    await queueSubscriptionNotice(tx, local.organizationId, subscription.id, event, status);
  });
  const scheduledOperation = await prisma.organizationBillingOperation.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
  if (scheduledOperation?.operation === "scheduled_plan_change" && scheduledOperation.status === "authorized" && scheduledOperation.sourceSubscriptionId && scheduledOperation.startAt && scheduledOperation.startAt > new Date()) {
    const source = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: scheduledOperation.sourceSubscriptionId } });
    if (source && !source.cancelAtCycleEnd) {
      await razorpayRequest(`/subscriptions/${encodeURIComponent(source.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: true });
      await prisma.organizationSubscription.update({ where: { id: source.id }, data: { cancelAtCycleEnd: true } });
    }
  }
  return { received: true };
}
