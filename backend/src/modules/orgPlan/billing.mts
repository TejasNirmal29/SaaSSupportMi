import crypto from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { finalizePublicSignupFromWebhook } from "@/modules/public/signup.mts";
import { addBillingInterval, amountToRazorpaySubunits, calculateProratedUpgradeAmount, calculateTrialUpgradeAmount } from "./billingMath.mts";
import { calculateSubscriptionTax } from "./subscriptionTax.mts";
import { assertPlanQuota, PlanQuotaError } from "./planQuota.mts";
import { hasSubscriptionAccess } from "@/lib/subscriptionAccess.mts";

const RAZORPAY_API = "https://api.razorpay.com/v1";
const CHECKOUT_TTL_MS = 30 * 60 * 1000;
const NEW_ORGANIZATION_WINDOW_MS = 30 * 86_400_000;

function getNewOrganizationWindowEnd(createdAt: Date): Date {
  return new Date(createdAt.getTime() + NEW_ORGANIZATION_WINDOW_MS);
}

type CheckoutAssignment = (NonNullable<Parameters<typeof hasSubscriptionAccess>[0]> & {
  paymentMethod: string | null; planId: string; currency: string; billingInterval: string;
}) | null | undefined;

function checkoutConflictsWithAssignment(assigned: CheckoutAssignment, checkout: NonNullable<CheckoutAssignment>) {
  if (!assigned) return false;
  if (assigned.paymentMethod === "platform_managed" &&
      (hasSubscriptionAccess(assigned) || (assigned.status === "unpaid" &&
        (assigned.planId !== checkout.planId || assigned.currency !== checkout.currency || assigned.billingInterval !== checkout.billingInterval)))) return true;
  return hasSubscriptionAccess(assigned) && !["complimentary", "complimentary_trial"].includes(assigned.paymentMethod ?? "");
}

function isStaleSubscriptionEvent(lastAt: Date | null, currentStatus: string, eventAt: Date, nextStatus: string) {
  if (!lastAt) return false;
  if (lastAt.getTime() !== eventAt.getTime()) return lastAt > eventAt;
  // Provider timestamps have second precision. Prefer the later lifecycle
  // state when two deliveries share a timestamp.
  const rank: Record<string, number> = {
    created: 0, authenticated: 1, trialing: 1, active: 2,
    pending: 3, halted: 3, paused: 3, cancelled: 4, completed: 4, expired: 4,
  };
  return (rank[nextStatus] ?? 0) < (rank[currentStatus] ?? 0);
}

// A captured payment must remain visible to operators if usage changed while
// checkout was open. Never grant the lower plan or silently discard the payment.
async function recordCheckoutQuotaReconciliation(tx: any, local: any, error: PlanQuotaError, paymentId?: string) {
  await tx.organizationSubscription.update({ where: { id: local.id }, data: { lastPaymentId: paymentId ?? local.lastPaymentId, checkoutExpiresAt: null } });
  await tx.organizationBillingOperation.upsert({
    where: { razorpaySubscriptionId: local.razorpaySubscriptionId },
    create: {
      organizationId: local.organizationId, operation: "checkout_reconciliation", status: "reconciliation_required",
      targetPlanId: local.planId, razorpaySubscriptionId: local.razorpaySubscriptionId, razorpayPlanId: local.razorpayPlanId,
      currency: local.currency, billingInterval: local.billingInterval, amount: local.grossAmount,
      taxableAmount: local.taxableAmount, taxRateBps: local.taxRateBps, taxAmount: local.taxAmount,
      grossAmount: local.grossAmount, taxJurisdiction: local.taxJurisdiction, paymentId,
      metadata: { reason: "quota_exceeded_after_payment", violations: error.violations },
    },
    update: { status: "reconciliation_required", paymentId, metadata: { reason: "quota_exceeded_after_payment", violations: error.violations } },
  });
}

function getSubscriptionPeriodEnd(subscription: { currentStart: Date | null; currentEnd: Date | null; billingInterval: string }, now = new Date()) {
  if (subscription.currentEnd && subscription.currentEnd > now) return subscription.currentEnd;
  if (subscription.currentStart && ["monthly", "yearly"].includes(subscription.billingInterval)) {
    const derivedEnd = addBillingInterval(subscription.currentStart, subscription.billingInterval as "monthly" | "yearly");
    if (derivedEnd > now) return derivedEnd;
  }
  return subscription.currentEnd;
}

function getNextAccessBoundary(subscription: { currentStart: Date | null; currentEnd: Date | null; trialEndsAt: Date | null; billingInterval: string }, now = new Date()) {
  const periodEnd = getSubscriptionPeriodEnd(subscription, now);
  return [periodEnd, subscription.trialEndsAt]
    .filter((value): value is Date => value instanceof Date && value > now)
    .sort((a, b) => a.getTime() - b.getTime())[0] ?? periodEnd;
}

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
    throw new AppError(message, response.status >= 400 && response.status < 500 ? 409 : 502);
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

type RazorpayPlan = { id?: string; period?: string; interval?: number; item?: { amount?: number; unit_amount?: number; currency?: string; active?: boolean } };

function providerPlanPeriod(billingInterval: string) {
  if (billingInterval === "monthly") return "monthly";
  if (billingInterval === "yearly") return "yearly";
  throw new AppError("Unsupported billing interval for Razorpay.", 409);
}

function providerPlanMatches(plan: RazorpayPlan, amountSubunits: number, currency: string, billingInterval: string) {
  const item = plan.item;
  return Boolean(
    plan.id?.startsWith("plan_") &&
    plan.period === providerPlanPeriod(billingInterval) &&
    Number(plan.interval) === 1 &&
    Number(item?.amount ?? item?.unit_amount) === amountSubunits &&
    String(item?.currency ?? "").toUpperCase() === currency.toUpperCase() &&
    item?.active !== false,
  );
}

async function findMatchingRazorpayPlan(amountSubunits: number, currency: string, billingInterval: string) {
  // Razorpay returns at most 100 plans per page. Walk the configured account's
  // pages so matching local price mappings reuse an exact provider definition.
  for (let skip = 0; skip < 10_000; skip += 100) {
    const page = await razorpayRequest<{ items?: RazorpayPlan[]; count?: number }>(`/plans?count=100&skip=${skip}`);
    const items = Array.isArray(page?.items) ? page.items : [];
    const match = items.find((plan) => providerPlanMatches(plan, amountSubunits, currency, billingInterval));
    if (match?.id) return match;
    if (items.length < 100) break;
  }
  return null;
}

async function getOrCreateRazorpayPlan(input: {
  plan: { id: string; code: string; name: string; description: string | null };
  amountSubunits: number; currency: string; billingInterval: string; description?: string;
}) {
  const matching = await findMatchingRazorpayPlan(input.amountSubunits, input.currency, input.billingInterval);
  if (matching?.id) return matching.id;
  const remote = await razorpayRequest<RazorpayPlan>("/plans", "POST", {
    period: providerPlanPeriod(input.billingInterval), interval: 1,
    item: {
      name: `SupportMi ${input.plan.name} ${input.billingInterval}`.slice(0, 80),
      amount: input.amountSubunits,
      currency: input.currency,
      ...(input.description ? { description: input.description.slice(0, 255) } : input.plan.description ? { description: input.plan.description.slice(0, 255) } : {}),
    },
    notes: { supportmi_plan_id: input.plan.id, supportmi_plan_code: input.plan.code, billing_interval: input.billingInterval },
  });
  if (!remote.id || !providerPlanMatches(remote, input.amountSubunits, input.currency, input.billingInterval)) {
    throw new AppError("Razorpay returned a plan that does not match the requested amount and billing period.", 502);
  }
  return remote.id;
}

/** Create or reuse a provider plan before the local price is committed. */
export async function createRazorpayPlanPrice(input: {
  plan: { id: string; code: string; name: string; description: string | null };
  amount: number;
  currency: string;
  billingInterval: string;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new AppError("This plan price is not configured for checkout.", 409);
  }
  return getOrCreateRazorpayPlan({
    plan: input.plan,
    amountSubunits: amountToRazorpaySubunits(input.amount, input.currency),
    currency: input.currency,
    billingInterval: input.billingInterval,
  });
}

export async function ensureRazorpayPlanPrice(plan: { id: string; code: string; name: string; description: string | null }, price: { id: string; amount: unknown; currency: string; billingInterval: string; razorpayPlanId: string | null }) {
  const amount = Number(price.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError("This plan price is not configured for checkout.", 409);
  const amountSubunits = amountToRazorpaySubunits(amount, price.currency);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${price.id}, 0))`;
    const current = await tx.planPrice.findUnique({ where: { id: price.id } });
    if (!current) throw new AppError("The local plan price no longer exists.", 409);
    if (current.razorpayPlanId) {
      const linked = await razorpayRequest<RazorpayPlan>(`/plans/${encodeURIComponent(current.razorpayPlanId)}`);
      if (!providerPlanMatches(linked, amountSubunits, current.currency, current.billingInterval)) {
        throw new AppError("The linked Razorpay plan does not match this local price. Update the mapping before checkout.", 409);
      }
      return current.razorpayPlanId;
    }
    const id = await getOrCreateRazorpayPlan({ plan, amountSubunits, currency: current.currency, billingInterval: current.billingInterval });
    await tx.planPrice.update({ where: { id: current.id }, data: { razorpayPlanId: id } });
    return id;
  });
}

export async function verifyRazorpayPlanPrice(planId: string, amount: number, currency: string, billingInterval: string) {
  const providerPlan = await razorpayRequest<RazorpayPlan>(`/plans/${encodeURIComponent(planId)}`);
  if (!providerPlanMatches(providerPlan, amountToRazorpaySubunits(amount, currency), currency, billingInterval)) {
    throw new AppError("The provider plan does not match the saved subscription amount, currency, or interval.", 409);
  }
  return providerPlan;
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
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const prior = await tx.razorpayTaxPlanMapping.findUnique({ where });
    if (prior && Number(prior.taxableAmount) === tax.taxableAmount && Number(prior.taxAmount) === tax.taxAmount && Number(prior.grossAmount) === tax.grossAmount) {
      const linked = await razorpayRequest<RazorpayPlan>(`/plans/${encodeURIComponent(prior.razorpayPlanId)}`);
      if (!providerPlanMatches(linked, amountToRazorpaySubunits(tax.grossAmount, price.currency), price.currency, price.billingInterval)) {
        throw new AppError("The linked tax-inclusive Razorpay plan no longer matches this checkout price.", 409);
      }
      return { razorpayPlanId: prior.razorpayPlanId, ...tax };
    }
    const razorpayPlanId = await getOrCreateRazorpayPlan({
      plan, amountSubunits: amountToRazorpaySubunits(tax.grossAmount, price.currency), currency: price.currency,
      billingInterval: price.billingInterval,
      description: `Base ${tax.taxableAmount} ${price.currency}; GST ${tax.taxRateBps / 100}% ${tax.taxAmount} ${price.currency}`,
    });
    const mapping = await tx.razorpayTaxPlanMapping.upsert({
      where,
      create: { planId: plan.id, billingInterval: price.billingInterval, currency: price.currency, taxJurisdiction: tax.taxJurisdiction, taxRateBps: tax.taxRateBps, taxableAmount: tax.taxableAmount, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, razorpayPlanId },
      update: { taxableAmount: tax.taxableAmount, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, razorpayPlanId },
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

export function matchesCapturedPayment(payment: any, gross: number, currency: string): boolean {
  return Boolean(gross > 0 && payment && payment.status === "captured" && Number(payment.amount_refunded ?? 0) === 0 &&
    String(payment.currency).toUpperCase() === currency.toUpperCase() &&
    Number(payment.amount) === amountToRazorpaySubunits(gross, currency));
}

async function endSourceForScheduledChange(operationId: string, sourceSubscriptionId: string) {
  const claim = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "organization_billing_operations" WHERE "id" = ${operationId} FOR UPDATE`;
    const operation = await tx.organizationBillingOperation.findUnique({ where: { id: operationId } });
    const source = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: sourceSubscriptionId } });
    if (!operation || !source) throw new AppError("The scheduled plan change source could not be found. Retry from Billing.", 409);
    if (["cancelled", "expired", "completed"].includes(source.status) || source.cancelAtCycleEnd) return null;
    const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
    const requestedAt = typeof metadata.sourceCancellationRequestedAt === "string"
      ? Date.parse(metadata.sourceCancellationRequestedAt) : 0;
    if (metadata.sourceCancellationState === "requesting" && Number.isFinite(requestedAt) && Date.now() - requestedAt < 30_000) {
      throw new AppError("The previous subscription cancellation is still being confirmed. Retry shortly.", 503);
    }
    const trial = Boolean(source.trialEndsAt && source.trialEndsAt > new Date());
    await tx.organizationBillingOperation.update({ where: { id: operationId }, data: {
      metadata: { ...metadata, sourceCancellationState: "requesting", sourceCancellationRequestedAt: new Date().toISOString(), sourceCancellationSubscriptionId: source.razorpaySubscriptionId },
    } });
    return { source, trial };
  });
  if (!claim) return;

  const { source, trial } = claim;
  const cancelAtCycleEnd = !trial;
  let terminalStatus: "cancelled" | "expired" | null = null;
  if (source.razorpaySubscriptionId.startsWith("sub_")) {
    terminalStatus = await requestProviderPlanChangeCancellation(
      source.razorpaySubscriptionId,
      cancelAtCycleEnd,
      "Razorpay has not confirmed that the current subscription will end with the scheduled plan change. The replacement remains pending; retry verification or reconciliation.",
    );
  }

  await prisma.$transaction(async (tx) => {
    const operation = await tx.organizationBillingOperation.findUnique({ where: { id: operationId } });
    const metadata = (operation?.metadata ?? {}) as Record<string, unknown>;
    await tx.organizationSubscription.update({ where: { id: source.id }, data: {
      ...(!cancelAtCycleEnd || terminalStatus ? { status: terminalStatus ?? "cancelled" } : {}),
      cancelAtCycleEnd: cancelAtCycleEnd && terminalStatus === null,
    } });
    await tx.organizationBillingOperation.update({ where: { id: operationId }, data: {
      metadata: { ...metadata, sourceCancellationState: "confirmed", sourceCancellationConfirmedAt: new Date().toISOString(), sourceCancellationSubscriptionId: source.razorpaySubscriptionId },
    } });
  });
}

async function requestProviderPlanChangeCancellation(
  subscriptionId: string,
  cancelAtCycleEnd: boolean,
  failureMessage: string,
): Promise<"cancelled" | "expired" | null> {
  try {
    const remote = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: cancelAtCycleEnd });
    if (remote?.id !== subscriptionId) throw new AppError("Razorpay did not identify the subscription it processed.", 503);
    const terminalStatus = ["cancelled", "expired"].includes(String(remote.status)) ? remote.status as "cancelled" | "expired" : null;
    const cycleEndFlagOmitted = remote.cancel_at_cycle_end === null || remote.cancel_at_cycle_end === undefined;
    const cycleEndAccepted = cancelAtCycleEnd && cycleEndFlagOmitted && ["active", "authenticated"].includes(String(remote.status));
    if (terminalStatus || (remote.cancel_at_cycle_end === true && cancelAtCycleEnd) || cycleEndAccepted) return terminalStatus;
    throw new AppError(failureMessage, 503);
  } catch (error) {
    const remote = await fetchRazorpaySubscription(subscriptionId).catch(() => null);
    const terminalStatus = remote && ["cancelled", "expired"].includes(String(remote.status)) ? remote.status as "cancelled" | "expired" : null;
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    const alreadyScheduled = cancelAtCycleEnd && /already.*(cancel|end)|cancel.*already/i.test(message) && remote && ["active", "authenticated"].includes(String(remote.status));
    const accepted = terminalStatus !== null ||
      (cancelAtCycleEnd && remote?.cancel_at_cycle_end === true) ||
      (!cancelAtCycleEnd && remote?.cancel_at_cycle_end === false && ["active", "authenticated"].includes(String(remote.status))) ||
      alreadyScheduled;
    if (accepted) return terminalStatus;
    throw new AppError(failureMessage, 503);
  }
}

export async function findSignupAuthorizationPayment(subscription: any, contact: string, currency: string) {
  const createdAt = Number(subscription?.created_at);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return null;
  const from = createdAt;
  const to = Math.min(Math.floor(Date.now() / 1000), createdAt + 30 * 60);
  if (to < from) return null;

  const payments = await razorpayRequest<{ count?: number; items?: any[] }>(
    `/payments?from=${from}&to=${to}&count=100`,
  );
  const expectedContact = contact.replace(/\D/g, "").slice(-10);
  const matches = (payments.items ?? []).filter((payment) => {
    const paymentContact = String(payment.contact ?? "").replace(/\D/g, "").slice(-10);
    return paymentContact === expectedContact &&
      String(payment.currency).toUpperCase() === currency.toUpperCase() &&
      ["authorized", "captured", "refunded"].includes(String(payment.status)) &&
      (payment.subscription_id == null || payment.subscription_id === subscription.id) &&
      (currency.toUpperCase() !== "INR" || (Number(payment.amount) > 0 && Number(payment.amount) <= 500));
  });
  if ((payments.count ?? matches.length) > (payments.items ?? []).length || matches.length !== 1) return null;
  return typeof matches[0]?.id === "string" ? matches[0].id : null;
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

export async function createRazorpayReplacementSubscriptionForUpgrade(input: {
  planId: string; operationId: string; organizationId: string; targetPlanId: string;
  billingInterval: string; startAt: Date; upfrontAmount?: number; upfrontDescription?: string; currency?: string;
}) {
  const now = Math.floor(Date.now() / 1000);
  return razorpayRequest<any>("/subscriptions", "POST", {
    plan_id: input.planId,
    total_count: input.billingInterval === "yearly" ? 100 : 1200,
    quantity: 1,
    customer_notify: true,
    expire_by: now + Math.floor(CHECKOUT_TTL_MS / 1000),
    start_at: Math.floor(input.startAt.getTime() / 1000),
    ...(Number.isSafeInteger(input.upfrontAmount) && Number(input.upfrontAmount) > 0 ? {
      addons: [{ item: {
        name: (input.upfrontDescription || "Prorated plan upgrade").slice(0, 80),
        amount: Number(input.upfrontAmount), currency: input.currency ?? "INR",
      } }],
    } : {}),
    notes: {
      supportmi_organization_id: input.organizationId,
      supportmi_plan_id: input.targetPlanId,
      supportmi_operation_id: input.operationId,
      supportmi_operation: "upgrade_now",
    },
  });
}

export async function fetchRazorpaySubscription(subscriptionId: string) {
  return razorpayRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

async function reconcileInPlaceScheduledChange(operation: {
  id: string;
  status: string;
  sourceSubscriptionId: string | null;
  razorpayPlanId: string | null;
  metadata: unknown;
}, currentProviderPlanId: string): Promise<"authorized" | "not_applied"> {
  if (!operation.sourceSubscriptionId || (operation.metadata as Record<string, unknown> | null)?.inPlaceScheduled !== true) {
    throw new AppError("The previous billing change needs provider reconciliation. Refresh Billing before retrying.", 409);
  }
  const remote = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
  if (remote.has_scheduled_changes === true) {
    const pending = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/retrieve_scheduled_changes`);
    if (pending?.plan_id !== operation.razorpayPlanId) {
      throw new AppError("Razorpay has a scheduled change that does not match this billing request. Contact SupportMi before retrying.", 409);
    }
    if (operation.status !== "authorized") {
      await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "authorized" } });
    }
    return "authorized";
  }
  if (operation.status === "reconciliation_required" && remote.has_scheduled_changes === false && remote.plan_id === currentProviderPlanId) {
    // The provider confirms the in-place update did not apply. It is safe to
    // fall back to a replacement mandate without leaving a dead operation to
    // block retries.
    await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "failed" } });
    return "not_applied";
  }
  throw new AppError("Razorpay has not confirmed whether the previous plan change was applied. Keep the current subscription in place and retry reconciliation.", 409);
}

export async function cancelRazorpayForPlatformOverride(subscriptionId: string) {
  let remote = await fetchRazorpaySubscription(subscriptionId);
  if (["cancelled", "completed", "expired"].includes(String(remote.status))) return;
  try {
    await razorpayRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
  } catch (error) {
    remote = await fetchRazorpaySubscription(subscriptionId).catch(() => null);
    if (!remote || !["cancelled", "completed", "expired"].includes(String(remote.status))) throw error;
    return;
  }
  remote = await fetchRazorpaySubscription(subscriptionId);
  if (!["cancelled", "completed", "expired"].includes(String(remote.status))) {
    throw new AppError("Razorpay has not confirmed cancellation. Retry after reconciliation.", 409);
  }
}

export async function cancelPendingRazorpaySubscription(subscriptionId: string) {
  let remote = await fetchRazorpaySubscription(subscriptionId);
  if (["cancelled", "expired"].includes(String(remote.status))) return remote;
  if (["authenticated", "active", "completed"].includes(String(remote.status))) {
    throw new AppError("Razorpay already has an authorized subscription. Reconcile it before starting another checkout.", 409);
  }
  await razorpayRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
  remote = await fetchRazorpaySubscription(subscriptionId);
  if (!["cancelled", "expired"].includes(String(remote.status))) {
    throw new AppError("Razorpay has not confirmed cancellation of the earlier signup subscription.", 409);
  }
  return remote;
}

export async function listRazorpaySubscriptionInvoices(subscriptionId: string) {
  return razorpayRequest<any>(`/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`);
}
export async function getRazorpayPayment(paymentId: string) { return razorpayRequest<any>(`/payments/${encodeURIComponent(paymentId)}`); }
async function fetchRazorpayInvoice(invoiceId: string) { return razorpayRequest<any>(`/invoices/${encodeURIComponent(invoiceId)}`); }

async function resolveCapturedSubscriptionUpfrontPayment(input: {
  subscriptionId: string; amount: number; currency: string; candidatePaymentId?: string | null;
}) {
  const expectedAmount = amountToRazorpaySubunits(input.amount, input.currency);
  const currency = input.currency.toUpperCase();
  const matchesInvoice = (invoice: any, expectedPaymentId?: string) =>
    invoice?.status === "paid" && invoice.subscription_id === input.subscriptionId &&
    Number(invoice.amount_paid ?? invoice.amount ?? 0) === expectedAmount &&
    String(invoice.currency ?? currency).toUpperCase() === currency &&
    (!expectedPaymentId || invoice.payment_id === expectedPaymentId) &&
    (Array.isArray(invoice.line_items) ? invoice.line_items : []).some((line: any) =>
      line.type === "addon" && Number(line.amount) * Number(line.quantity ?? 1) === expectedAmount);
  const verifyPayment = async (paymentId: string, invoice?: any) => {
    const payment = await fetchRazorpayPayment(paymentId).catch(() => null);
    if (!payment || payment.status !== "captured" || Number(payment.amount_refunded ?? 0) !== 0 || Number(payment.amount) !== expectedAmount ||
        String(payment.currency ?? "").toUpperCase() !== currency) return null;
    const linkedInvoice = invoice ?? (payment.invoice_id ? await fetchRazorpayInvoice(payment.invoice_id).catch(() => null) : null);
    if (payment.subscription_id !== input.subscriptionId && !matchesInvoice(linkedInvoice, payment.id)) return null;
    return { id: payment.id as string, payment, invoice: linkedInvoice };
  };

  if (input.candidatePaymentId) {
    const candidate = await verifyPayment(input.candidatePaymentId);
    if (candidate) return candidate;
  }
  const invoices = await listRazorpaySubscriptionInvoices(input.subscriptionId).catch(() => ({ items: [] }));
  for (const invoice of Array.isArray(invoices?.items) ? invoices.items : []) {
    if (!matchesInvoice(invoice) || typeof invoice.payment_id !== "string") continue;
    const result = await verifyPayment(invoice.payment_id, invoice);
    if (result) return result;
  }
  return null;
}

export async function createRazorpayOrder(amount: number, currency: string, receipt: string, notes: Record<string, string>) {
  return razorpayRequest<any>("/orders", "POST", {
    amount: amountToRazorpaySubunits(amount, currency), currency, receipt: receipt.slice(0, 40), notes,
  });
}

export async function updateRazorpaySubscription(subscriptionId: string, planId: string, scheduleChangeAt: "now" | "cycle_end", startAt?: Date) {
  return razorpayRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, "PATCH", { plan_id: planId, schedule_change_at: scheduleChangeAt, customer_notify: true, ...(startAt ? { start_at: Math.floor(startAt.getTime() / 1000) } : {}) });
}

async function fetchRazorpayPayment(paymentId: string) { return razorpayRequest<any>(`/payments/${encodeURIComponent(paymentId)}`); }
async function fetchRazorpayOrder(orderId: string) { return razorpayRequest<any>(`/orders/${encodeURIComponent(orderId)}`); }
async function fetchRazorpayOrderPayments(orderId: string) { return razorpayRequest<any>(`/orders/${encodeURIComponent(orderId)}/payments`); }
async function fetchRazorpayPaymentRefunds(paymentId: string) { return razorpayRequest<any>(`/payments/${encodeURIComponent(paymentId)}/refunds?count=100`); }

export async function verifyOrderSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = credentials();
  const expected = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return secureEqualHex(signature, expected);
}

function secureEqualHex(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

async function queueSubscriptionNotice(tx: any, organizationId: string, subscriptionId: string, event: string, status: string, paymentId?: string) {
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
  const dedupeKey = event === "subscription.charged" && paymentId
    ? `${subscriptionId}:${event}:${paymentId}` : `${subscriptionId}:${event}`;
  await tx.subscriptionEmailOutbox.upsert({
    where: { dedupeKey },
    create: { dedupeKey, organizationId, emailType: event, payload: { ...message, recipients, status } },
    update: {},
  });
}

export async function listBillablePlans(organizationId: string) {
  const [organization, plans] = await Promise.all([prisma.organization.findUnique({ where: { id: organizationId }, select: { billingCountry: true } }), prisma.plan.findMany({
    where: { isActive: true, isPublic: true, prices: { some: {} } },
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
  })]);
  if (!organization) throw new AppError("Organization not found.", 404);
  return plans.map(plan => ({ ...plan, prices: plan.prices.map(price => ({ ...price,
    amount: Number(price.amount), ...calculateSubscriptionTax({ baseAmount: Number(price.amount), currency: price.currency, country: organization.billingCountry }),
  })) }));
}

export async function listOrganizationPlanOffers(organizationId: string) {
  const now = new Date();
  await prisma.organizationPlanOffer.updateMany({ where: { organizationId, status: "offered", expiresAt: { lt: now } }, data: { status: "expired" } });
  const offers = await prisma.organizationPlanOffer.findMany({
    where: { organizationId, OR: [{ status: "offered", expiresAt: { gt: now } }, { status: "accepted" }] },
    include: { plan: true }, orderBy: { createdAt: "desc" },
  });
  return offers.map((offer) => ({
    id: offer.id, status: offer.status, expiresAt: offer.expiresAt, terms: offer.terms,
    currency: offer.currency, billingInterval: offer.billingInterval,
    baseAmount: Number(offer.baseAmount), taxableAmount: Number(offer.taxableAmount),
    taxRateBps: offer.taxRateBps, taxAmount: Number(offer.taxAmount), grossAmount: Number(offer.grossAmount),
    taxJurisdiction: offer.taxJurisdiction,
    plan: {
      id: offer.plan.id, code: offer.plan.code, name: offer.plan.name, description: offer.plan.description,
      sortOrder: offer.plan.sortOrder, maxAgents: offer.plan.maxAgents, maxOrgAdmins: offer.plan.maxOrgAdmins,
      maxTicketsMonth: offer.plan.maxTicketsMonth, maxContacts: offer.plan.maxContacts, storageMb: offer.plan.storageMb,
      featureTicketing: offer.plan.featureTicketing, featureAssignAgents: offer.plan.featureAssignAgents,
      featureEmailNotifications: offer.plan.featureEmailNotifications, featureAuditLogs: offer.plan.featureAuditLogs,
      featureRbac: offer.plan.featureRbac, featureReports: offer.plan.featureReports, featureSla: offer.plan.featureSla,
      featureMfa: offer.plan.featureMfa, featureMultiBranch: offer.plan.featureMultiBranch, featureLiveChat: offer.plan.featureLiveChat,
    },
  }));
}

// export async function getOrganizationBilling(organizationId: string) {
//   const [organization, subscription, loadedOperations] = await Promise.all([
//     prisma.organization.findUnique({ where: { id: organizationId }, include: { plan: true, isNew: true, createdAt: true,users: { where: { role: "ORG_ADMIN", isActive: true }, select: { name: true, email: true, phone: true }, take: 1 } } }),
//     prisma.organizationSubscription.findFirst({
//       where: { organizationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { plan: true, charges: true },
//     }),
//     prisma.organizationBillingOperation.findMany({ where: { organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } }, include: { targetPlan: true }, orderBy: { createdAt: "desc" }, take: 10 }),
//   ]);
//   if(organization?.isNew){

//   }

//   if (!organization) throw new AppError("Organization not found", 404);
//   // A successful Razorpay payment can reach the server before the browser
//   // callback. Reconcile eligible upgrade attempts while loading Billing so
//   // the customer is not left with a stale "checkout is open" banner.
//   for (const operation of loadedOperations) {
//     if (operation.operation !== "upgrade_now" || !["pending", "payment_captured", "authorized", "reconciliation_required"].includes(operation.status)) continue;
//     try { await reconcileImmediatePlanUpgrade({ organizationId, operationId: operation.id }); }
//     catch { /* Leave uncertain provider states visible for a safe retry. */ }
//   }
//   const operations = await prisma.organizationBillingOperation.findMany({
//     where: { organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } },
//     include: { targetPlan: true }, orderBy: { createdAt: "desc" }, take: 10,
//   });
//   const invoices = subscription && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? await listRazorpaySubscriptionInvoices(subscription.razorpaySubscriptionId).catch(() => ({ items: [] })) : { items: [] };
//   return {
//     organizationName: organization.name,
//     org_is_new: organization.isNew,
//     assignedPlan: { id: organization.plan.id, code: organization.plan.code, name: organization.plan.name, monthlyPriceInr: organization.plan.monthlyPriceInr, sortOrder: organization.plan.sortOrder },
//     subscription: subscription ? {
//       status: subscription.status,
//       plan: { id: subscription.plan.id, code: subscription.plan.code, name: subscription.plan.name },
//       razorpaySubscriptionId: subscription.razorpaySubscriptionId,
//       keyId: process.env.RAZORPAY_KEY_ID?.trim() || null,
//       trialEndsAt: subscription.trialEndsAt,
//       currentStart: subscription.currentStart,
//       currentEnd: subscription.currentEnd,
//       cancelAtCycleEnd: subscription.cancelAtCycleEnd,
//       checkoutExpiresAt: subscription.checkoutExpiresAt,
//       currency: subscription.currency,
//       billingInterval: subscription.billingInterval,
//       price: Number(subscription.price),
//       taxableAmount: Number(subscription.taxableAmount),
//       taxRateBps: subscription.taxRateBps,
//       taxAmount: Number(subscription.taxAmount),
//       grossAmount: Number(subscription.grossAmount),
//       taxJurisdiction: subscription.taxJurisdiction,
//       paymentMethod: subscription.paymentMethod,
//       cardLast4: subscription.cardLast4,
//       cardNetwork: subscription.cardNetwork,
//       lastPaymentId: subscription.lastPaymentId,
//       customer: organization.users[0] ?? null,
//     } : null,
//     invoices: (invoices?.items ?? []).map((invoice: any) => {
//       const currency = invoice.currency ?? subscription?.currency ?? "INR";
//       const amount = Number(invoice.amount ?? 0) / (currency === "JPY" ? 1 : 100);
//       const matchedCharge = subscription?.charges.find((charge: any) =>
//         charge.razorpayPaymentId && charge.razorpayPaymentId === invoice.payment_id &&
//         charge.currency === currency && Math.abs(Number(charge.amountCharged) - amount) < 0.01);
//       const matchedRecurringTaxSnapshot = subscription && currency === subscription.currency && Math.abs(amount - Number(subscription.grossAmount)) < 0.01;
//       const taxableAmount = matchedCharge ? Number(matchedCharge.taxableAmount)
//         : matchedRecurringTaxSnapshot ? Number(subscription.taxableAmount) : amount;
//       const taxRateBps = matchedCharge ? matchedCharge.taxRateBps
//         : matchedRecurringTaxSnapshot ? subscription.taxRateBps : 0;
//       const taxAmount = matchedCharge ? Number(matchedCharge.taxAmount)
//         : matchedRecurringTaxSnapshot ? Number(subscription.taxAmount) : 0;
//       return {
//         id: invoice.id, invoiceNumber: invoice.invoice_number, status: invoice.status, amount,
//         taxableAmount, taxRateBps, taxAmount,
//         taxJurisdiction: matchedCharge ? matchedCharge.taxJurisdiction : matchedRecurringTaxSnapshot ? subscription.taxJurisdiction : "UNKNOWN",
//         taxCollected: matchedCharge ? Boolean(matchedCharge.taxCollected) : Boolean(matchedRecurringTaxSnapshot && taxAmount > 0),
//         currency, issuedAt: fromEpoch(invoice.issued_at), paidAt: fromEpoch(invoice.paid_at),
//         shortUrl: invoice.short_url, description: invoice.description,
//       };
//     }),
//     operations: operations.map((item) => ({ id: item.id, operation: item.operation, status: item.status, abortRequested: Boolean((item.metadata as Record<string, unknown> | null)?.abortRequested), replacementAuthorizationRequired: Boolean((item.metadata as Record<string, unknown> | null)?.replacementAuthorizationRequired), paymentCaptured: Boolean((item.metadata as Record<string, unknown> | null)?.prorationPaymentCaptured), fullTermCharge: Boolean((item.metadata as Record<string, unknown> | null)?.fullTermCharge), targetPlanId: item.targetPlanId, planCode: item.targetPlan?.code, planName: item.targetPlan?.name, currency: item.currency, billingInterval: item.billingInterval, amount: Number(item.amount), taxableAmount: Number(item.taxableAmount), taxRateBps: item.taxRateBps, taxAmount: Number(item.taxAmount), grossAmount: Number(item.grossAmount), orderId: item.razorpayOrderId, subscriptionId: item.razorpaySubscriptionId, paymentId: item.paymentId, startAt: item.startAt, expiresAt: item.expiresAt })),
//   };
// }

export async function getOrganizationBilling(organizationId: string) {
  const [organization, subscription, loadedOperations, subscriptionHistory] = await Promise.all([
    prisma.organization.findUnique({ 
      where: { id: organizationId }, 
      include: { 
        plan: { include: { prices: { where: { currency: "INR", billingInterval: "monthly" }, take: 1 } } }, 
        users: { 
          where: { role: "ORG_ADMIN", isActive: true }, 
          select: { name: true, email: true, phone: true }, 
          take: 1 
        } 
      } 
    }),
    prisma.organizationSubscription.findFirst({
      where: { organizationId, status: { notIn: ["created", "failed"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { plan: true, charges: true },
    }),
    prisma.organizationBillingOperation.findMany({ where: { organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } }, include: { targetPlan: true }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.organizationSubscription.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, include: { plan: true, charges: true } }),
  ]);

  if (!organization) throw new AppError("Organization not found", 404);

  // Accounts created through the complimentary Basic-trial signup have an
  // assigned plan but no provider subscription. Materialize that trial locally
  // so Billing, cancellation, and plan-change flows have a consistent source
  // subscription to work with. The synthetic provider ids are never sent to
  // Razorpay; upgrades use a replacement mandate with the appropriate start date.
  if (!subscription && organization.isNew && organization.plan.code === "BASIC") {
    const trialEndsAt = new Date(Math.min(
      getNewOrganizationWindowEnd(organization.createdAt).getTime(),
      organization.createdAt.getTime() + (organization.plan.trialDays || 30) * 86_400_000,
    ));
    const price = organization.plan.prices?.find((item: any) => item.currency === "INR" && item.billingInterval === "monthly");
    const tax = calculateSubscriptionTax({ baseAmount: Number(price?.amount ?? 0), currency: "INR", country: organization.billingCountry });
    await prisma.organizationSubscription.upsert({
      where: { razorpaySubscriptionId: `trial_${organizationId}` },
      update: {},
      create: {
        organizationId,
        planId: organization.plan.id,
        razorpaySubscriptionId: `trial_${organizationId}`,
        razorpayPlanId: "trial_basic",
        currency: "INR",
        billingInterval: "monthly",
        price: price?.amount ?? 0,
        ...tax,
        status: trialEndsAt > new Date() ? "trialing" : "expired",
        trialEndsAt,
        currentStart: organization.createdAt,
        currentEnd: trialEndsAt,
        paymentMethod: "complimentary_trial",
      },
    });
    return getOrganizationBilling(organizationId);
  }

  // If the organization is new, short-circuit and return the "Customise" complimentary plan payload
  if (organization.isNew && !subscription) {
    const startDate = organization.createdAt || new Date();
    // Set access through date to exactly 10 years and ~3 months from now to match screenshot logic
    const endDate = new Date(startDate);
    // endDate.setFullYear(startDate.getFullYear() + 10);
    endDate.setMonth(endDate.getMonth() + 1);

    return {
      organizationName: organization.name,
      org_is_new: true,
      assignedPlan: {
        id: "customize-plan",
        code: "CUSTOMIZE",
        name: "Customize",
        monthlyPriceInr: 0,
        sortOrder: 0,
      },
      subscription: {
        status: "active",
        plan: {
          id: "customize-plan",
          code: "CUSTOMIZE",
          name: "Customize",
        },
        razorpaySubscriptionId: null,
        keyId: null,
        trialEndsAt: null,
        currentStart: startDate,
        currentEnd: endDate,
        cancelAtCycleEnd: false,
        checkoutExpiresAt: null,
        currency: "INR",
        billingInterval: "monthly",
        price: 0,
        taxableAmount: 0,
        taxRateBps: 0,
        taxAmount: 0,
        grossAmount: 0,
        taxJurisdiction: organization.billingCountry ?? "UNKNOWN",
        paymentMethod: "complimentary",
        cardLast4: null,
        cardNetwork: null,
        lastPaymentId: null,
        customer: organization.users[0] ?? null,
      },
      invoices: [],
      operations: [],
    };
  }

  // A successful Razorpay payment can reach the server before the browser
  // callback. Reconcile eligible upgrade attempts while loading Billing so
  // the customer is not left with a stale "checkout is open" banner.
  for (const operation of loadedOperations) {
    if (operation.operation === "checkout_reconciliation" && operation.status === "reconciliation_required" &&
        operation.razorpaySubscriptionId && operation.paymentId) {
      try {
        await confirmOrganizationCheckout({ organizationId, subscriptionId: operation.razorpaySubscriptionId, paymentId: operation.paymentId });
        const resolved = await prisma.organizationBillingOperation.findUnique({ where: { id: operation.id }, select: { status: true } });
        if (resolved?.status === "completed") return getOrganizationBilling(organizationId);
      } catch { /* Retain the payment for reconciliation until verification succeeds. */ }
    }
    if (operation.operation !== "upgrade_now" || !["pending", "payment_captured", "authorized", "reconciliation_required"].includes(operation.status)) continue;
    try {
      const result = await reconcileImmediatePlanUpgrade({ organizationId, operationId: operation.id });
      if (result.status === "completed") return getOrganizationBilling(organizationId);
    }
    catch { /* Leave uncertain provider states visible for a safe retry. */ }
  }
  const operations = await prisma.organizationBillingOperation.findMany({
    where: { organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } },
    include: { targetPlan: true }, orderBy: { createdAt: "desc" }, take: 10,
  });
  const invoices = subscription && subscription.razorpaySubscriptionId.startsWith("sub_") && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? await listRazorpaySubscriptionInvoices(subscription.razorpaySubscriptionId).catch(() => ({ items: [] })) : { items: [] };
  const recordedPayments = subscriptionHistory.flatMap((item) => item.charges.map((charge) => ({
    id: `charge:${charge.id}`,
    invoiceNumber: charge.razorpayPaymentId ?? charge.razorpayEventId,
    status: "paid",
    amount: Number(charge.amountCharged),
    taxableAmount: Number(charge.taxableAmount),
    taxRateBps: charge.taxRateBps,
    taxAmount: Number(charge.taxAmount),
    taxCollected: charge.taxCollected,
    currency: charge.currency,
    issuedAt: charge.chargedAt,
    paidAt: charge.chargedAt,
    description: `${item.plan.name} subscription payment`,
    shortUrl: null,
  })));
  return {
    organizationName: organization.name,
    subscriptionEndsOn: organization.subscriptionEndsOn,
    org_is_new: organization.isNew,
    assignedPlan: { id: organization.plan.id, code: organization.plan.code, name: organization.plan.name, monthlyPriceInr: organization.plan.monthlyPriceInr, sortOrder: organization.plan.sortOrder },
    subscription: subscription ? {
      status: subscription.status,
      plan: { id: subscription.plan.id, code: subscription.plan.code, name: subscription.plan.name, sortOrder: subscription.plan.sortOrder },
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
    invoices: [...recordedPayments, ...(invoices?.items ?? []).map((invoice: any) => {
      const currency = invoice.currency ?? subscription?.currency ?? "INR";
      const amount = Number(invoice.amount ?? 0) / (currency === "JPY" ? 1 : 100);
      const matchedCharge = subscription?.charges.find((charge: any) =>
        charge.razorpayPaymentId && charge.razorpayPaymentId === invoice.payment_id &&
        charge.currency === currency && Math.abs(Number(charge.amountCharged) - amount) < 0.01);
      const matchedRecurringTaxSnapshot = subscription && currency === subscription.currency && Math.abs(amount - Number(subscription.grossAmount)) < 0.01;
      const taxableAmount = matchedCharge ? Number(matchedCharge.taxableAmount)
        : matchedRecurringTaxSnapshot ? Number(subscription.taxableAmount) : amount;
      const taxRateBps = matchedCharge ? matchedCharge.taxRateBps
        : matchedRecurringTaxSnapshot ? subscription.taxRateBps : 0;
      const taxAmount = matchedCharge ? Number(matchedCharge.taxAmount)
        : matchedRecurringTaxSnapshot ? Number(subscription.taxAmount) : 0;
      return {
        id: invoice.id, invoiceNumber: invoice.invoice_number, status: invoice.status, amount,
        taxableAmount, taxRateBps, taxAmount,
        taxJurisdiction: matchedCharge ? matchedCharge.taxJurisdiction : matchedRecurringTaxSnapshot ? subscription.taxJurisdiction : "UNKNOWN",
        taxCollected: matchedCharge ? Boolean(matchedCharge.taxCollected) : Boolean(matchedRecurringTaxSnapshot && taxAmount > 0),
        currency, issuedAt: fromEpoch(invoice.issued_at), paidAt: fromEpoch(invoice.paid_at),
        shortUrl: invoice.short_url, description: invoice.description,
      };
    })],
    operations: operations.map((item) => ({ ...((item.metadata as Record<string, unknown> | null)?.reason === "quota_exceeded_after_payment" ? { quotaViolations: (item.metadata as Record<string, unknown> | null)?.violations ?? [] } : {}), id: item.id, operation: item.operation, status: item.status, inPlaceReview: Boolean((item.metadata as Record<string, unknown> | null)?.inPlace), inPlaceScheduled: Boolean((item.metadata as Record<string, unknown> | null)?.inPlaceScheduled), abortRequested: Boolean((item.metadata as Record<string, unknown> | null)?.abortRequested), replacementAuthorizationRequired: Boolean((item.metadata as Record<string, unknown> | null)?.replacementAuthorizationRequired), paymentCaptured: Boolean((item.metadata as Record<string, unknown> | null)?.prorationPaymentCaptured), fullTermCharge: Boolean((item.metadata as Record<string, unknown> | null)?.fullTermCharge), targetPlanId: item.targetPlanId, planCode: item.targetPlan?.code, planName: item.targetPlan?.name, currency: item.currency, billingInterval: item.billingInterval, amount: Number(item.amount), taxableAmount: Number(item.taxableAmount), taxRateBps: item.taxRateBps, taxAmount: Number(item.taxAmount), grossAmount: Number(item.grossAmount), orderId: item.razorpayOrderId, subscriptionId: item.razorpaySubscriptionId, paymentId: item.paymentId, startAt: item.startAt, expiresAt: item.expiresAt })),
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
  const [organization, plan, latest, current] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, include: { plan: true, users: { where: { id: actorId }, select: { name: true, email: true, phone: true }, take: 1 } } }),
    prisma.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true, isPublic: true, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId, status: { notIn: ["created", "failed"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);
  if (!plan) throw new AppError("The selected plan is unavailable.", 404);
  if (current?.status === "unpaid" && current.paymentMethod === "platform_managed" &&
      (current.planId !== plan.id || current.currency !== currency || current.billingInterval !== billingInterval)) {
    throw new AppError("Subscribe to the plan and billing period assigned by the platform administrator.", 409);
  }
  await assertPlanQuota(organizationId, plan);
  const price = plan.prices[0];
  if (!price || Number(price.amount) < 1) throw new AppError(`The selected ${currency} ${billingInterval} plan price is not configured for online billing.`, 409);
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });

  if (latest?.status === "created" && latest.checkoutExpiresAt && latest.checkoutExpiresAt > new Date() && latest.planId === plan.id && latest.currency === currency && latest.billingInterval === billingInterval) {
    if (Number(latest.taxableAmount) !== tax.taxableAmount || latest.taxRateBps !== tax.taxRateBps || Number(latest.grossAmount) !== tax.grossAmount || latest.taxJurisdiction !== tax.taxJurisdiction) {
      throw new AppError("A checkout is already open with the previous billing tax details. Finish or close it before starting a new authorization.", 409);
    }
    const prefill = organization.users[0];
    return { subscriptionId: latest.razorpaySubscriptionId, keyId: getRazorpayKeyId(), plan: { id: plan.id, code: plan.code, name: plan.name, price: Number(price.amount), taxableAmount: Number(latest.taxableAmount), taxRateBps: latest.taxRateBps, taxAmount: Number(latest.taxAmount), grossAmount: Number(latest.grossAmount), taxJurisdiction: latest.taxJurisdiction, currency, billingInterval }, trialDays: billingInterval === "monthly" && latest.trialEndsAt && latest.trialEndsAt > new Date() ? plan.trialDays : 0, prefill: prefill ? { name: prefill.name, email: prefill.email, contact: prefill.phone } : undefined };
  }
  if (latest?.status === "created" && latest.checkoutExpiresAt && latest.checkoutExpiresAt <= new Date()) {
    await cancelPendingRazorpaySubscription(latest.razorpaySubscriptionId);
    // An abandoned checkout never provided access. Keep it out of the
    // current-subscription query, which excludes created/failed attempts.
    await prisma.organizationSubscription.update({ where: { id: latest.id }, data: { status: "failed", checkoutExpiresAt: null } });
  }

  const now = new Date();
  const isComplimentaryAccess = latest?.paymentMethod === "complimentary" || latest?.paymentMethod === "complimentary_trial";
  const isBasicTrialAccess = Boolean(
    latest?.trialEndsAt && latest.trialEndsAt > now &&
    ["trialing", "active", "authenticated", "pending", "halted"].includes(latest.status),
  );
  const hasAccessThroughCurrentSubscription = hasSubscriptionAccess(current, now);
  if (hasAccessThroughCurrentSubscription && !isComplimentaryAccess && !isBasicTrialAccess) {
    throw new AppError("Your current subscription is still active. You can start a new plan after its access period ends.", 409);
  }
  if (isBasicTrialAccess) throw new AppError("Choose Upgrade now or Change at renewal to preserve your trial billing dates.", 409);
  const pendingBillingOperation = await prisma.organizationBillingOperation.findFirst({ where: {
    organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] },
  }, orderBy: { createdAt: "desc" } });
  if (pendingBillingOperation) throw new AppError("A previous billing action is still open or needs reconciliation. Resolve it before starting another subscription.", 409);

  const taxedPlan = await ensureTaxedRazorpayPlanPrice(plan, price, organization.billingCountry);
  const razorpayPlanId = taxedPlan.razorpayPlanId;
  // Trials are provisioned locally at signup. Paid checkout never starts
  // another trial or creates a trial mandate.
  const trialDays = 0;
  const nowEpoch = Math.floor(Date.now() / 1000);
  const trialEndsAt = null;
  const remote = await razorpayRequest<any>("/subscriptions", "POST", {
    plan_id: razorpayPlanId,
    total_count: billingInterval === "yearly" ? 100 : 1200,
    quantity: 1,
    customer_notify: true,
    expire_by: nowEpoch + Math.floor(CHECKOUT_TTL_MS / 1000),
    notes: { supportmi_organization_id: organization.id, supportmi_plan_id: plan.id, supportmi_operation: operation },
  });
  if (typeof remote?.id !== "string" || !remote.id.startsWith("sub_")) {
    throw new AppError("Razorpay returned an invalid subscription reference.", 502);
  }

  try {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
      const assigned = await tx.organizationSubscription.findFirst({
        where: { organizationId, status: { notIn: ["created", "failed"] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      const openCheckout = await tx.organizationSubscription.findFirst({ where: { organizationId, status: "created" } });
      if (assigned?.id !== current?.id || assigned?.status !== current?.status || openCheckout) {
        throw new AppError("Billing changed or another checkout is open. Refresh Billing before retrying.", 409);
      }
      await tx.organizationSubscription.create({ data: {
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
      } });
    });
  } catch (error) {
    // A concurrent platform assignment or checkout can win after the provider
    // creates this mandate. Do not leave the unused mandate open.
    await cancelRazorpayForPlatformOverride(remote.id);
    throw error;
  }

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
  return confirmOrganizationCheckout(input);
}

// Reconciliation rechecks the provider payment and organization binding.
async function confirmOrganizationCheckout(input: { organizationId: string; paymentId: string; subscriptionId: string }) {
  const local = await prisma.organizationSubscription.findUnique({
    where: { razorpaySubscriptionId: input.subscriptionId }, include: { plan: true },
  });
  if (!local || local.organizationId !== input.organizationId) throw new AppError("Subscription checkout was not found for this organization.", 404);
  if (local.paymentMethod === "platform_override_retired" || !["created", "active", "authenticated", "trialing"].includes(local.status)) {
    throw new AppError("This checkout is no longer available. Refresh Billing.", 409);
  }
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
  const trialing = Boolean(local.trialEndsAt && local.trialEndsAt > new Date());
  if (!trialing) {
    const payment = await getRazorpayPayment(input.paymentId);
    if (remote.status !== "active" || (payment.subscription_id && payment.subscription_id !== remote.id) ||
        !matchesCapturedPayment(payment, Number(local.grossAmount), local.currency)) {
      throw new AppError("The recurring payment has not been captured. Refresh Billing after Razorpay confirms it.", 409);
    }
  }

  const now = new Date();
  const quotaError = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${input.organizationId} FOR UPDATE`;
    const locked = await tx.organizationSubscription.findUnique({ where: { id: local.id } });
    if (!locked || locked.status !== "created" || locked.paymentMethod === "platform_override_retired") {
      throw new AppError("This checkout is no longer available. Refresh Billing.", 409);
    }
    const assigned = await tx.organizationSubscription.findFirst({
      where: { organizationId: input.organizationId, status: { notIn: ["created", "failed"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (checkoutConflictsWithAssignment(assigned, local)) {
      throw new AppError("The platform administrator changed the assigned subscription. Refresh Billing.", 409);
    }
    try {
      const plan = await tx.plan.findUniqueOrThrow({ where: { id: local.planId } });
      await assertPlanQuota(input.organizationId, plan, tx);
    } catch (error) {
      if (!(error instanceof PlanQuotaError)) throw error;
      await recordCheckoutQuotaReconciliation(tx, local, error, input.paymentId);
      return error;
    }
    await tx.organizationSubscription.update({
      where: { id: local.id }, data: {
        status: trialing ? "trialing" : String(remote.status),
        currentStart: fromEpoch(remote.current_start),
        currentEnd: fromEpoch(remote.current_end),
        cancelAtCycleEnd: Boolean(remote.cancel_at_cycle_end),
        lastPaymentId: input.paymentId,
        paymentMethod: remote.payment_method ?? local.paymentMethod,
        checkoutExpiresAt: null,
      },
    });
    await tx.organization.update({ where: { id: input.organizationId }, data: { planId: local.planId, isNew: false, subscriptionEndsOn: null } });
    await tx.organizationBillingOperation.updateMany({
      where: { razorpaySubscriptionId: local.razorpaySubscriptionId, operation: "checkout_reconciliation", status: "reconciliation_required" },
      data: { status: "completed" },
    });
    return null;
  });
  if (quotaError) throw quotaError;
  return { status: trialing ? "trialing" : String(remote.status), planName: local.plan.name, trialEndsAt: local.trialEndsAt };
}

export async function cancelPendingOrganizationCheckout(organizationId: string) {
  const pending = await prisma.organizationSubscription.findFirst({ where: { organizationId, status: "created" }, orderBy: { createdAt: "desc" } });
  if (!pending) return { cancelled: false };
  if (pending.lastPaymentId) throw new AppError("A payment was received for this checkout. Resolve its billing reconciliation before cancelling.", 409);
  await cancelPendingRazorpaySubscription(pending.razorpaySubscriptionId);
  await prisma.organizationSubscription.update({ where: { id: pending.id }, data: { status: "failed", checkoutExpiresAt: null } });
  return { cancelled: true };
}

export async function cancelOrganizationSubscription(organizationId: string) {
  let local = await prisma.organizationSubscription.findFirst({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
  });
  if (local?.status === "cancelled") {
    throw new AppError("Auto-renewal is already cancelled for this subscription.", 409);
  }
  if (local && !["active", "authenticated", "trialing", "pending", "halted"].includes(local.status)) {
    local = null;
  }
  if (!local) {
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      include: { plan: { include: { prices: { where: { currency: "INR", billingInterval: "monthly" }, take: 1 } } } },
    });
    const trialEligible = Boolean(
      organization?.isNew &&
      organization.createdAt &&
      getNewOrganizationWindowEnd(organization.createdAt) > new Date(),
    );
    if (trialEligible && organization?.plan.code === "BASIC") {
      const trialEndsAt = new Date(Math.min(
        getNewOrganizationWindowEnd(organization.createdAt).getTime(),
        organization.createdAt.getTime() + (organization.plan.trialDays || 30) * 86_400_000,
      ));
      const tax = calculateSubscriptionTax({
        baseAmount: Number(organization.plan.prices[0]?.amount ?? 0), currency: "INR", country: organization.billingCountry,
      });
      local = await prisma.organizationSubscription.create({
        data: {
          organizationId,
          planId: organization.plan.id,
          razorpaySubscriptionId: `trial_${organizationId}`,
          razorpayPlanId: "trial_basic",
          currency: "INR",
          billingInterval: "monthly",
          price: organization.plan.prices[0]?.amount ?? 0,
          ...tax,
          status: trialEndsAt > new Date() ? "trialing" : "expired",
          trialEndsAt,
          currentStart: organization.createdAt,
          currentEnd: trialEndsAt,
          paymentMethod: "complimentary_trial",
        },
      });
    }
  }
  if (!local) throw new AppError("No active subscription was found.", 404);
  if (local.paymentMethod === "platform_managed") throw new AppError("This plan is managed by the platform administrator.", 409);
  const now = new Date();
  const cancellingDuringTrial = Boolean(local.trialEndsAt && local.trialEndsAt > now);
  if (local.razorpaySubscriptionId.startsWith("trial_")) {
    const updated = await prisma.organizationSubscription.update({
      where: { id: local.id },
      data: { status: "cancelled", cancelAtCycleEnd: false },
    });
    return {
      status: updated.status,
      cancelAtCycleEnd: false,
      currentEnd: updated.currentEnd,
      cancelledDuringTrial: cancellingDuringTrial,
      cancelledBeforeFirstCycle: false,
      trialAccessUntil: cancellingDuringTrial ? local.trialEndsAt : null,
    };
  }
  const cancellingBeforeFirstCycle = !cancellingDuringTrial
    && local.status === "authenticated"
    && (!local.currentStart || local.currentStart > now)
    && (!local.currentEnd || local.currentEnd <= now);
  const cancelImmediately = cancellingDuringTrial || cancellingBeforeFirstCycle;
  const remote = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(local.razorpaySubscriptionId)}/cancel`, "POST", {
    // Razorpay rejects end-of-cycle cancellation before the first billing cycle.
    // Cancel the mandate immediately and preserve any already-paid access window.
    cancel_at_cycle_end: !cancelImmediately,
  });
  const updated = await prisma.organizationSubscription.update({
    where: { id: local.id },
    data: {
      status: cancelImmediately ? "cancelled" : String(remote.status ?? local.status),
      cancelAtCycleEnd: cancelImmediately ? false : Boolean(remote.cancel_at_cycle_end ?? true),
      currentStart: fromEpoch(remote.current_start) ?? local.currentStart,
      currentEnd: fromEpoch(remote.current_end) ?? (cancellingBeforeFirstCycle ? local.currentEnd ?? local.currentStart : local.currentEnd),
      lastWebhookAt: now,
    },
  });
  const accessUntil = cancellingDuringTrial ? local.trialEndsAt : cancellingBeforeFirstCycle ? local.currentStart : null;
  return {
    status: updated.status,
    cancelAtCycleEnd: updated.cancelAtCycleEnd,
    currentEnd: updated.currentEnd,
    cancelledDuringTrial: cancellingDuringTrial,
    cancelledBeforeFirstCycle: cancellingBeforeFirstCycle,
    trialAccessUntil: accessUntil,
  };
}

async function persistChargedTaxSnapshot(tx: any, subscriptionRow: any, payload: any, eventId: string, eventAt: Date, snapshot?: any) {
  const payment = payload?.payload?.payment?.entity;
  const amountSubunits = Number(payment?.amount ?? payload?.payload?.invoice?.entity?.amount);
  if (!Number.isFinite(amountSubunits) || amountSubunits <= 0) return;
  const scale = subscriptionRow.currency === "JPY" ? 1 : 100;
  const amountCharged = amountSubunits / scale;
  const taxSnapshot = snapshot ?? subscriptionRow;
  const grossSubunits = amountToRazorpaySubunits(Number(taxSnapshot.grossAmount), subscriptionRow.currency);
  try {
    await tx.organizationSubscriptionCharge.create({ data: {
      razorpayEventId: eventId,
      razorpayPaymentId: payment?.id ?? subscriptionRow.lastPaymentId ?? undefined,
      organizationSubscriptionId: subscriptionRow.id,
      organizationId: subscriptionRow.organizationId,
      currency: payment?.currency ?? subscriptionRow.currency,
      taxJurisdiction: taxSnapshot.taxJurisdiction,
      taxRateBps: taxSnapshot.taxRateBps,
      taxableAmount: taxSnapshot.taxableAmount,
      taxAmount: taxSnapshot.taxAmount,
      grossAmount: taxSnapshot.grossAmount,
      amountCharged,
      taxCollected: (payment?.currency ?? subscriptionRow.currency) === subscriptionRow.currency && amountSubunits === grossSubunits && Number(taxSnapshot.taxAmount) > 0,
      chargedAt: eventAt,
    } });
  } catch (error: any) {
    if (error?.code !== "P2002") throw error;
  }
}

async function createDeferredSubscription(organizationId: string, actorId: string, planCode: string, currency: string, billingInterval: string, operation: "renewal" | "scheduled_plan_change", offerId?: string) {
  const [organization, current] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, include: { users: { where: { id: actorId }, select: { name: true, email: true, phone: true }, take: 1 } } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } }),
  ]);
  if (!organization || !current) throw new AppError("An existing organization subscription is required for this action.", 409);
  const offer = offerId ? await prisma.organizationPlanOffer.findFirst({
    where: { id: offerId, organizationId, status: { in: ["offered", "accepted"] }, expiresAt: { gt: new Date() } },
    include: { plan: { include: { prices: { where: { currency, billingInterval }, take: 1 } } } },
  }) : null;
  if (offerId && (!offer || offer.plan.code !== planCode.toUpperCase() || offer.currency !== currency || offer.billingInterval !== billingInterval)) {
    throw new AppError("This Enterprise offer is unavailable or does not match the selected billing terms.", 409);
  }
  const target = offer?.plan ?? (operation === "renewal"
    ? await prisma.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } })
    : await prisma.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true, isPublic: true, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } }));
  if (!target?.prices[0]) throw new AppError("This plan price is not configured for the selected currency and billing period.", 409);
  if (operation === "renewal" && (current.planId !== target.id || current.currency !== currency || current.billingInterval !== billingInterval)) {
    throw new AppError("Renewal must use your current plan, currency, and billing period.", 409);
  }
  const now = new Date();
  const operationsThatBlockThisRequest = ["scheduled_plan_change", "upgrade_now"];
  let otherOpenOperation = await prisma.organizationBillingOperation.findFirst({ where: {
    organizationId, operation: { in: operationsThatBlockThisRequest, not: operation },
    status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] },
  }, orderBy: { createdAt: "desc" } });
  // Close an expired checkout only after the provider confirms cancellation.
  // An unknown provider outcome must remain available for reconciliation.
  if (otherOpenOperation?.expiresAt && otherOpenOperation.expiresAt <= now &&
      ["creating", "pending"].includes(otherOpenOperation.status)) {
    if (otherOpenOperation.operation !== "scheduled_plan_change" || !otherOpenOperation.razorpaySubscriptionId) {
      throw new AppError("An earlier billing checkout needs reconciliation before another can be started.", 409);
    }
    await cancelPendingRazorpaySubscription(otherOpenOperation.razorpaySubscriptionId);
    await prisma.organizationBillingOperation.update({
      where: { id: otherOpenOperation.id },
      data: { status: "cancelled" },
    });
    otherOpenOperation = null;
  }
  if (otherOpenOperation) {
    throw new AppError("Another renewal or scheduled plan change is already open. Finish or cancel it before starting a different billing action.", 409);
  }
  const price = target.prices[0];
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });
  if (offer && (Number(offer.baseAmount) !== Number(price.amount) || Number(offer.taxableAmount) !== tax.taxableAmount || offer.taxRateBps !== tax.taxRateBps || Number(offer.taxAmount) !== tax.taxAmount || Number(offer.grossAmount) !== tax.grossAmount || offer.taxJurisdiction !== tax.taxJurisdiction)) {
    throw new AppError("The Enterprise offer price or tax snapshot changed. Ask SupportMi for a refreshed offer.", 409);
  }
  let existing = await prisma.organizationBillingOperation.findFirst({ where: { organizationId, operation, status: { in: ["creating", "pending", "authorized", "reconciliation_required"] } }, orderBy: { createdAt: "desc" } });
  if (existing && (existing.targetPlanId !== target.id || existing.currency !== currency || existing.billingInterval !== billingInterval)) {
    throw new AppError("A different billing change is already open. Finish or cancel it before starting another.", 409);
  }
  if (existing?.razorpaySubscriptionId) {
    if (existing.operation !== operation) throw new AppError("Another renewal or scheduled plan change is already open. Finish or cancel it before starting a different billing action.", 409);
    if (offerId && ((existing.metadata as Record<string, unknown>)?.offerId !== offerId)) throw new AppError("Another billing change is already in progress. Resolve it before using this offer.", 409);
    if (existing.status === "reconciliation_required") throw new AppError("The previous billing change needs provider reconciliation. Contact SupportMi before starting another.", 409);
    if (existing.status === "pending" && existing.expiresAt && existing.expiresAt <= now) {
      let remote = await fetchRazorpaySubscription(existing.razorpaySubscriptionId);
      if (remote.id !== existing.razorpaySubscriptionId || remote.plan_id !== existing.razorpayPlanId || remote.notes?.supportmi_operation_id !== existing.id || remote.notes?.supportmi_organization_id !== organizationId) {
        throw new AppError("The expired billing checkout does not match its saved provider operation. SupportMi must reconcile it before retrying.", 409);
      }
      if (remote.status === "created" && Number(remote.expire_by) > Math.floor(Date.now() / 1000)) {
        // Razorpay still has a valid checkout; reuse it even if our local timer elapsed.
      } else if (["created", "expired", "cancelled"].includes(String(remote.status))) {
        if (remote.status === "created") remote = await cancelPendingRazorpaySubscription(existing.razorpaySubscriptionId);
        if (!["expired", "cancelled"].includes(String(remote.status))) throw new AppError("Razorpay has not confirmed cancellation of the expired checkout.", 409);
        await prisma.organizationBillingOperation.update({ where: { id: existing.id }, data: { status: "cancelled" } });
        const expiredOfferId = typeof (existing.metadata as Record<string, unknown> | null)?.offerId === "string" ? String((existing.metadata as Record<string, unknown>).offerId) : null;
        if (expiredOfferId) {
          const expiredOffer = await prisma.organizationPlanOffer.findFirst({ where: { id: expiredOfferId, organizationId } });
          if (expiredOffer?.status === "accepted") await prisma.organizationPlanOffer.update({ where: { id: expiredOffer.id }, data: { status: expiredOffer.expiresAt > now ? "offered" : "expired" } });
        }
        existing = null;
      } else {
        throw new AppError("Razorpay has an authorized or uncertain result for the expired checkout. Reconcile it before opening another.", 409);
      }
    }
    if (!existing) {
      // The provider confirmed the prior attempt ended; continue with a fresh checkout below.
    } else {
    if (Number(existing.taxableAmount) !== tax.taxableAmount || existing.taxRateBps !== tax.taxRateBps || Number(existing.grossAmount) !== tax.grossAmount || existing.taxJurisdiction !== tax.taxJurisdiction) {
      throw new AppError("A renewal or plan-change checkout is already open with the previous billing tax details. Finish or cancel it before starting another.", 409);
    }
      return { operationId: existing.id, subscriptionId: existing.razorpaySubscriptionId, keyId: getRazorpayKeyId(), plan: { id: target.id, code: target.code, name: target.name, price: Number(target.prices[0].amount), taxableAmount: Number(existing.taxableAmount), taxRateBps: existing.taxRateBps, taxAmount: Number(existing.taxAmount), grossAmount: Number(existing.grossAmount), taxJurisdiction: existing.taxJurisdiction, currency, billingInterval }, startAt: existing.startAt, prefill: organization.users[0], authorized: existing.status === "authorized" };
    }
  }
  if (existing) throw new AppError("A previous billing request is still being reconciled. Contact SupportMi before opening another checkout.", 409);
  const taxedPlan = await ensureTaxedRazorpayPlanPrice(target, price, organization.billingCountry);
  const planId = taxedPlan.razorpayPlanId;
  // A cancelled trial still grants access through trialEndsAt. If the customer
  // renews before then, authorize the replacement mandate now but defer its
  // first billing cycle until that existing access ends.
  const periodEnd = getSubscriptionPeriodEnd(current, now);
  const futureAccessEnds = [periodEnd, current.trialEndsAt]
    .filter((value): value is Date => value instanceof Date && value > now)
    .sort((a, b) => a.getTime() - b.getTime());
  const startsAt = current.trialEndsAt && current.trialEndsAt > now
    ? current.trialEndsAt : futureAccessEnds[0] ?? now;
  const operationRow = await prisma.organizationBillingOperation.create({ data: {
    organizationId, operation, status: "creating", sourceSubscriptionId: current.razorpaySubscriptionId,
    targetPlanId: target.id, currency, billingInterval, amount: tax.grossAmount, taxableAmount: tax.taxableAmount, taxRateBps: tax.taxRateBps, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount, taxJurisdiction: tax.taxJurisdiction, startAt: startsAt,
    expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS), razorpayPlanId: planId, metadata: offerId ? { offerId } : {},
  } });
  let createdRemote: any;
  try {
    createdRemote = await razorpayRequest<any>("/subscriptions", "POST", {
      plan_id: planId, total_count: billingInterval === "yearly" ? 100 : 1200, quantity: 1,
      customer_notify: true, expire_by: Math.floor(Date.now() / 1000) + Math.floor(CHECKOUT_TTL_MS / 1000),
      ...(startsAt.getTime() > Date.now() + 120_000 ? { start_at: Math.floor(startsAt.getTime() / 1000) } : {}),
      notes: { supportmi_organization_id: organization.id, supportmi_plan_id: target.id, supportmi_operation_id: operationRow.id, supportmi_operation: operation },
    });
    if (typeof createdRemote?.id !== "string" || !createdRemote.id.startsWith("sub_")) throw new AppError("Razorpay returned an invalid subscription reference.", 502);
    await prisma.organizationBillingOperation.update({ where: { id: operationRow.id }, data: { status: "pending", razorpaySubscriptionId: createdRemote.id } });
    if (offerId) await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "accepted" } });
    return { operationId: operationRow.id, subscriptionId: createdRemote.id, keyId: getRazorpayKeyId(), plan: { id: target.id, code: target.code, name: target.name, price: Number(price.amount), ...taxedPlan, currency, billingInterval }, startAt: startsAt, prefill: organization.users[0] };
  } catch (error) {
    await prisma.organizationBillingOperation.update({ where: { id: operationRow.id }, data: { status: "reconciliation_required", ...(typeof createdRemote?.id === "string" && createdRemote.id.startsWith("sub_") ? { razorpaySubscriptionId: createdRemote.id } : {}) } }).catch(() => undefined);
    if (offerId) await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "accepted" } }).catch(() => undefined);
    throw error;
  }
}

export async function startOrganizationRenewal(organizationId: string, actorId: string) {
  const current = await prisma.organizationSubscription.findFirst({ where: { organizationId }, orderBy: { createdAt: "desc" } });
  if (!current) throw new AppError("There is no subscription to renew.", 409);
  const cancelledTrialStillHasAccess = current.status === "cancelled" && current.trialEndsAt && current.trialEndsAt > new Date();
  const ended = ["expired", "cancelled", "completed"].includes(current.status)
    || Boolean(current.currentEnd && current.currentEnd <= new Date());
  if (!ended && !current.cancelAtCycleEnd && !cancelledTrialStillHasAccess) throw new AppError("Renewal checkout is available when your subscription is ending or has ended.", 409);
  return createDeferredSubscription(organizationId, actorId, (await prisma.plan.findUniqueOrThrow({ where: { id: current.planId } })).code, current.currency, current.billingInterval, "renewal");
}

async function cancelPriorRenewalAfterPlanAuthorization(organizationId: string, replacementOperationId: string) {
  const priorRenewal = await prisma.organizationBillingOperation.findFirst({
    where: { organizationId, operation: "renewal", id: { not: replacementOperationId }, status: { in: ["pending", "authorized"] } },
    orderBy: { createdAt: "desc" },
  });
  if (!priorRenewal) return;
  if (!priorRenewal.razorpaySubscriptionId || !priorRenewal.startAt || priorRenewal.startAt <= new Date()) {
    throw new AppError("The existing renewal has already started or needs reconciliation. Keep it in place and contact SupportMi before changing plans.", 409);
  }
  let remote = await fetchRazorpaySubscription(priorRenewal.razorpaySubscriptionId);
  if (!["cancelled", "expired"].includes(String(remote.status))) {
    try {
      remote = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(priorRenewal.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
    } catch (error) {
      remote = await fetchRazorpaySubscription(priorRenewal.razorpaySubscriptionId).catch(() => null);
      if (!remote || !["cancelled", "expired"].includes(String(remote.status))) throw error;
    }
  }
  if (!remote || !["cancelled", "expired"].includes(String(remote.status))) {
    remote = await fetchRazorpaySubscription(priorRenewal.razorpaySubscriptionId).catch(() => null);
    if (!remote || !["cancelled", "expired"].includes(String(remote.status))) {
      throw new AppError("The new plan is authorized, but Razorpay has not confirmed cancellation of the previous renewal. Refresh Billing and retry verification; do not authorize another checkout.", 503);
    }
  }
  await prisma.organizationBillingOperation.update({ where: { id: priorRenewal.id }, data: { status: "cancelled", lastWebhookAt: new Date() } });
}

async function isEligibleInternationalCard(source: any): Promise<boolean> {
  if (String(source.paymentMethod).toLowerCase() !== "card" || !source.lastPaymentId ||
      !source.razorpaySubscriptionId.startsWith("sub_")) return false;
  const payment = await fetchRazorpayPayment(source.lastPaymentId).catch(() => null);
  return payment?.method === "card" && payment.international === true &&
    (!payment.subscription_id || payment.subscription_id === source.razorpaySubscriptionId);
}

export async function startOrganizationPlanChange(organizationId: string, actorId: string, planCode: string, currency: string, billingInterval: string, mode: "now" | "renewal", offerId?: string, confirmInPlaceOperationId?: string) {
  if (confirmInPlaceOperationId && mode !== "now") throw new AppError("Only an immediate plan change can be confirmed.", 400);
  const [current, organization] = await Promise.all([
    prisma.organizationSubscription.findFirst({ where: { organizationId, status: { notIn: ["created", "failed"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { plan: true } }),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { billingCountry: true, users: { where: { id: actorId }, select: { name: true, email: true, phone: true }, take: 1 } } }),
  ]);
  if (!current) throw new AppError("Start a subscription before changing plans.", 409);
  if (!organization) throw new AppError("Organization not found", 404);
  const offer = offerId ? await prisma.organizationPlanOffer.findFirst({
    where: { id: offerId, organizationId, status: { in: ["offered", "accepted"] }, expiresAt: { gt: new Date() } },
    include: { plan: { include: { prices: { where: { currency, billingInterval }, take: 1 } } } },
  }) : null;
  if (offerId && (!offer || offer.plan.code !== planCode.toUpperCase() || offer.currency !== currency || offer.billingInterval !== billingInterval)) {
    throw new AppError("This Enterprise offer is unavailable or does not match the selected billing terms.", 409);
  }
  const target = offer?.plan ?? await prisma.plan.findFirst({ where: { code: planCode.toUpperCase(), isActive: true, isPublic: true } });
  if (!target) throw new AppError("The selected plan is unavailable.", 409);
  if (target.sortOrder < current.plan.sortOrder) {
    throw new AppError(hasSubscriptionAccess(current)
      ? "Lower plans become available after your current access period ends."
      : "Your access period has ended. Start a new checkout to select a plan.", 409);
  }
  await assertPlanQuota(organizationId, target);
  const activeTrial = Boolean(current.trialEndsAt && current.trialEndsAt > new Date() &&
    ["trialing", "cancelled", "authenticated", "active"].includes(current.status));
  if (current.paymentMethod === "platform_managed" && current.status === "active") {
    throw new AppError("This subscription is managed by the platform administrator.", 409);
  }
  const intervalOnlyChange = target.id === current.planId && billingInterval !== current.billingInterval;
  if (target.sortOrder <= current.plan.sortOrder && !intervalOnlyChange && !activeTrial && mode !== "renewal") throw new AppError("Downgrades can only take effect at renewal.", 409);
  if (activeTrial && mode === "renewal") {
    const checkout = await createDeferredSubscription(organizationId, actorId, planCode, currency, billingInterval, "scheduled_plan_change", offerId);
    return { ...checkout, trialDeferred: true };
  }
  if (intervalOnlyChange && mode !== "renewal") throw new AppError("Billing interval changes are available at renewal. Schedule the new interval to avoid an extra charge during the current period.", 409);
  const accessEndsAt = getNextAccessBoundary(current);
  if (mode === "renewal" && !accessEndsAt) throw new AppError("A renewal date is not available for this subscription. Contact support before scheduling a plan change.", 409);
  if (mode === "now" && currency !== current.currency) throw new AppError("Immediate upgrades cannot change currency. Schedule the change at renewal instead.", 409);
  if (mode === "now") {
    const scheduledChange = await prisma.organizationBillingOperation.findFirst({ where: {
      organizationId, operation: "scheduled_plan_change",
      status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] },
    }, orderBy: { createdAt: "desc" } });
    if (scheduledChange) throw new AppError("A renewal or future plan change is already open. Cancel or complete it before starting an immediate upgrade.", 409);
  }
  if (mode === "now") {
    const price = offer?.plan.prices[0] ?? await prisma.planPrice.findUnique({ where: { planId_billingInterval_currency: { planId: target.id, billingInterval, currency } } });
    if (!price) throw new AppError("This plan price is not configured for your currency and billing period.", 409);
    const targetTax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: organization.billingCountry });
    if (offer && (Number(offer.baseAmount) !== Number(price.amount) || Number(offer.taxableAmount) !== targetTax.taxableAmount || offer.taxRateBps !== targetTax.taxRateBps || Number(offer.taxAmount) !== targetTax.taxAmount || Number(offer.grossAmount) !== targetTax.grossAmount || offer.taxJurisdiction !== targetTax.taxJurisdiction)) {
      throw new AppError("The Enterprise offer price or tax snapshot changed. Ask SupportMi for a refreshed offer.", 409);
    }
    const now = new Date();
    const isFreeTrial = current.plan.code === "BASIC" && Boolean(current.trialEndsAt && current.trialEndsAt > now);
    const periodEnd = isFreeTrial ? current.trialEndsAt! : current.currentEnd;
    // An immediate upgrade during a trial can already be paid for while its
    // recurring mandate starts in the future. Credit that paid coverage on a
    // subsequent upgrade using the plan's daily rate.
    const prepaidSource = !isFreeTrial && current.status === "authenticated" && current.currentStart && current.currentStart > now
      ? await prisma.organizationBillingOperation.findFirst({ where: {
        organizationId, razorpaySubscriptionId: current.razorpaySubscriptionId,
        operation: "upgrade_now", status: "completed", targetPlanId: current.planId,
      }, select: { id: true } }) : null;
    const prepaidCycleDays = current.billingInterval === "yearly" ? 365 : 30;
    const periodStart = isFreeTrial ? current.currentStart ?? current.createdAt
      : prepaidSource && periodEnd ? new Date(periodEnd.getTime() - prepaidCycleDays * 86_400_000)
      : current.currentStart;
    if (!periodStart || !periodEnd || periodEnd <= now) throw new AppError("Immediate upgrades require verified billing period boundaries.", 409);
    // Upgrades from the Basic trial to any plan or billing interval are
    // prorated through the remaining trial days. The organization receives
    // the target plan entitlements as soon as the upgrade is verified; the
    // replacement recurring subscription still starts when the Basic trial
    // ends.
    const trialProration = isFreeTrial;
    const effectiveAt = isFreeTrial
      ? trialProration ? periodEnd : addBillingInterval(now, billingInterval as "monthly" | "yearly")
      : periodEnd;
    const isLocalTrialSubscription = current.razorpaySubscriptionId.startsWith("trial_");
    const remote = isLocalTrialSubscription
      ? null
      : await fetchRazorpaySubscription(current.razorpaySubscriptionId);
    const cancelledTrialWithAccess = isFreeTrial && current.status === "cancelled" && ["cancelled", "expired"].includes(String(remote?.status));
    if (!isLocalTrialSubscription && (!remote || (!cancelledTrialWithAccess && (!["active", "authenticated"].includes(String(remote.status)) || remote.cancel_at_cycle_end || current.cancelAtCycleEnd)))) throw new AppError("Immediate upgrades require an active subscription or an unexpired trial.", 409);
    if (!isLocalTrialSubscription && remote?.plan_id !== current.razorpayPlanId) throw new AppError("The provider subscription plan differs from SupportMi's current plan. Reconcile billing before upgrading.", 409);
    if (currency !== current.currency) throw new AppError("Immediate upgrades cannot change currency. Schedule the change at renewal instead.", 409);
    const sourceGross = isFreeTrial ? 0 : Number(current.grossAmount || current.price);
    const sourceBase = isFreeTrial ? 0 : Number(current.taxableAmount || current.price);
    const amount = isFreeTrial
      ? trialProration
        ? calculateTrialUpgradeAmount({ targetPrice: targetTax.grossAmount, trialStart: periodStart, trialEnd: periodEnd, now, currency, targetInterval: billingInterval as "monthly" | "yearly" })
        : targetTax.grossAmount
      : calculateProratedUpgradeAmount({ currentPrice: sourceGross, targetPrice: targetTax.grossAmount, currentStart: periodStart, currentEnd: periodEnd, currency, currentInterval: current.billingInterval as "monthly" | "yearly", targetInterval: billingInterval as "monthly" | "yearly" });
    if ((!isFreeTrial && billingInterval === current.billingInterval && Number(price.amount) <= Number(current.price)) || amount <= 0) throw new AppError("Immediate upgrade requires a higher recurring price and a billable remaining period. Schedule the change at renewal instead.", 409);
    if (amount < 1) throw new AppError("The amount is below the minimum supported immediate charge. Schedule the change at renewal instead.", 409);
    const existingOperation = await prisma.organizationBillingOperation.findFirst({
      where: { organizationId, sourceSubscriptionId: current.razorpaySubscriptionId, operation: "upgrade_now", status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } },
      orderBy: { createdAt: "desc" },
    });
    if (existingOperation) {
      const saved = (existingOperation.metadata ?? {}) as Record<string, unknown>;
      if (saved.inPlace === true) {
        if (existingOperation.targetPlanId !== target.id || existingOperation.currency !== currency || existingOperation.billingInterval !== billingInterval ||
            (confirmInPlaceOperationId && confirmInPlaceOperationId !== existingOperation.id)) {
          throw new AppError("Another plan change is already open. Resolve it before continuing.", 409);
        }
        if (existingOperation.status !== "pending") throw new AppError("This plan change needs reconciliation. Refresh Billing before retrying.", 409);
        if (confirmInPlaceOperationId) {
          if (Number(saved.targetPrice) !== Number(price.amount) || Number(saved.targetGrossAmount) !== targetTax.grossAmount ||
              Number(existingOperation.amount) !== amount) {
            throw new AppError("The upgrade price has changed. Cancel this review and start again.", 409);
          }
          if (!(await isEligibleInternationalCard(current)) || current.cancelAtCycleEnd ||
              !remote || !["active", "authenticated"].includes(String(remote.status)) || remote.cancel_at_cycle_end || remote.plan_id !== current.razorpayPlanId) {
            throw new AppError("This subscription is no longer eligible for an in-place change.", 409);
          }
          const claimed = await prisma.organizationBillingOperation.updateMany({ where: { id: existingOperation.id, status: "pending" }, data: { status: "reconciliation_required" } });
          if (!claimed.count) throw new AppError("This plan change is already being processed.", 409);
          try {
            await updateRazorpaySubscription(current.razorpaySubscriptionId, existingOperation.razorpayPlanId!, "now");
          } catch (error) {
            const latest = await fetchRazorpaySubscription(current.razorpaySubscriptionId).catch(() => null);
            if (latest?.plan_id !== existingOperation.razorpayPlanId) throw error;
          }
          return reconcileImmediatePlanUpgrade({ organizationId, operationId: existingOperation.id });
        }
        return { inPlaceReview: true, operationId: existingOperation.id, amountToday: Number(existingOperation.amount),
          baseAmountToday: Number(existingOperation.taxableAmount), taxAmountToday: Number(existingOperation.taxAmount), currency, billingInterval,
          recurringPrice: Number(saved.targetPrice), recurringTax: Number(saved.targetTaxAmount), recurringGrossAmount: Number(saved.targetGrossAmount),
          effectiveAt: existingOperation.startAt, plan: { id: target.id, code: target.code, name: target.name } };
      }
      if (saved.singlePaymentUpgrade === true) {
        if (saved.abortRequested) throw new AppError("The previous upgrade cancellation is still being reconciled. Refresh Billing and finish cancellation before trying again.", 409);
        if (existingOperation.targetPlanId !== target.id || existingOperation.currency !== currency || existingOperation.billingInterval !== billingInterval) {
          throw new AppError("A single-payment upgrade is already awaiting confirmation. Resume or reconcile it before starting another.", 409);
        }
        let paymentCaptured = existingOperation.status === "payment_captured";
        if (!paymentCaptured && existingOperation.razorpayOrderId) {
          const orderPayments = await fetchRazorpayOrderPayments(existingOperation.razorpayOrderId);
          const expectedAmount = amountToRazorpaySubunits(Number(existingOperation.amount), existingOperation.currency);
          paymentCaptured = (Array.isArray(orderPayments?.items) ? orderPayments.items : []).some((payment: any) =>
            payment.status === "captured" && String(payment.currency).toUpperCase() === existingOperation.currency.toUpperCase() && Number(payment.amount) === expectedAmount);
        }
        let replacementSubscriptionId = existingOperation.razorpaySubscriptionId;
        if (paymentCaptured && !replacementSubscriptionId) {
          replacementSubscriptionId = (await ensureTrialUpgradeReplacementAuthorization(existingOperation)).subscriptionId;
        }
        if (existingOperation.status === "reconciliation_required") throw new AppError("The single-payment upgrade needs provider reconciliation. Use Check payment status in Billing.", 409);
        if (isFreeTrial && !paymentCaptured && Math.abs(Number(existingOperation.amount) - amount) >= 0.01) {
          throw new AppError("This open trial-upgrade checkout uses an outdated trial price. Cancel it, then start the upgrade again to see the current charge.", 409);
        }
        return {
          operationId: existingOperation.id, orderId: existingOperation.razorpayOrderId,
          subscriptionId: replacementSubscriptionId,
          keyId: existingOperation.razorpayOrderId ? getRazorpayKeyId() : null,
          singlePaymentUpgrade: true, amountToday: Number(existingOperation.amount), proratedAmount: Number(existingOperation.amount),
          baseAmountToday: Number(existingOperation.taxableAmount), taxAmountToday: Number(existingOperation.taxAmount),
          currency: existingOperation.currency, billingInterval: existingOperation.billingInterval,
          recurringPrice: Number(saved.targetPrice), recurringTax: Number(saved.targetTaxAmount),
          recurringGrossAmount: Number(saved.targetGrossAmount), effectiveAt: existingOperation.startAt,
          fullTermCharge: saved.fullTermCharge === true,
          trialProration,
          paymentCaptured, replacementAuthorizationRequired: Boolean(replacementSubscriptionId), plan: { id: target.id, code: target.code, name: target.name },
          prefill: organization.users[0] ? { name: organization.users[0].name, email: organization.users[0].email, contact: organization.users[0].phone } : undefined,
        };
      }
      if (saved.singleCheckoutUpgrade === true) {
        if (saved.abortRequested) throw new AppError("The previous upgrade cancellation is still being reconciled. Refresh Billing and finish cancellation before trying again.", 409);
        if (existingOperation.targetPlanId !== target.id || existingOperation.currency !== currency || existingOperation.billingInterval !== billingInterval) {
          throw new AppError("A single-checkout upgrade is already awaiting confirmation. Resume or reconcile it before starting another.", 409);
        }
        if (!existingOperation.razorpaySubscriptionId) throw new AppError("The previous upgrade checkout is incomplete and needs reconciliation. Contact SupportMi before starting another change.", 409);
        if (existingOperation.status === "reconciliation_required") throw new AppError("The previous immediate upgrade needs billing reconciliation. Contact SupportMi before starting another change.", 409);
        const upfront = await resolveCapturedSubscriptionUpfrontPayment({
          subscriptionId: existingOperation.razorpaySubscriptionId, amount: Number(existingOperation.amount),
          currency: existingOperation.currency, candidatePaymentId: existingOperation.paymentId,
        });
        if (upfront || existingOperation.status === "authorized") {
          const reconciled = await reconcileImmediatePlanUpgrade({ organizationId, operationId: existingOperation.id });
          if (reconciled.status !== "completed") throw new AppError("The existing upgrade is still being confirmed. Refresh Billing before retrying.", 409);
          return { operationId: existingOperation.id, authorized: true, plan: { id: target.id, code: target.code, name: target.name } };
        }
        if (isFreeTrial && !upfront && Math.abs(Number(existingOperation.amount) - amount) >= 0.01) {
          throw new AppError("This open trial-upgrade checkout uses an outdated trial price. Cancel it, then start the upgrade again to see the current charge.", 409);
        }
        return {
          operationId: existingOperation.id, singleCheckoutUpgrade: true, subscriptionId: existingOperation.razorpaySubscriptionId,
          keyId: getRazorpayKeyId(), amountToday: Number(existingOperation.amount), proratedAmount: Number(existingOperation.amount),
          baseAmountToday: Number(existingOperation.taxableAmount), taxAmountToday: Number(existingOperation.taxAmount),
          currency: existingOperation.currency, billingInterval: existingOperation.billingInterval,
          recurringPrice: Number(saved.targetPrice), recurringTax: Number(saved.targetTaxAmount),
          recurringGrossAmount: Number(saved.targetGrossAmount), effectiveAt: existingOperation.startAt,
          fullTermCharge: saved.fullTermCharge === true,
          trialProration,
          paymentCaptured: Boolean(upfront), replacementAuthorizationRequired: true,
          prefill: organization.users[0] ? { name: organization.users[0].name, email: organization.users[0].email, contact: organization.users[0].phone } : undefined,
          plan: { id: target.id, code: target.code, name: target.name },
        };
      }
      if (existingOperation.status === "reconciliation_required") throw new AppError("The previous immediate upgrade needs billing reconciliation. Contact SupportMi before starting another change.", 409);
      if (existingOperation.targetPlanId !== target.id || existingOperation.currency !== currency || existingOperation.billingInterval !== billingInterval) {
        throw new AppError("An immediate upgrade is already awaiting payment or provider confirmation. Resume that upgrade before starting another.", 409);
      }
      if (offerId && saved.offerId !== offerId) throw new AppError("Another billing change is already in progress. Resolve it before using this offer.", 409);
      if (existingOperation.status !== "reconciliation_required" && (!existingOperation.razorpayOrderId || !existingOperation.razorpaySubscriptionId)) {
        throw new AppError("The previous upgrade checkout is incomplete and needs reconciliation. Contact SupportMi before starting another change.", 409);
      }
      let paymentCaptured = existingOperation.status === "payment_captured";
      if (!paymentCaptured && existingOperation.razorpayOrderId) {
        const orderPayments = await razorpayRequest<any>(`/orders/${encodeURIComponent(existingOperation.razorpayOrderId)}/payments`);
        const expectedAmount = amountToRazorpaySubunits(Number(existingOperation.amount), existingOperation.currency);
        paymentCaptured = (Array.isArray(orderPayments?.items) ? orderPayments.items : []).some((payment: any) =>
          payment.status === "captured" && String(payment.currency).toUpperCase() === existingOperation.currency.toUpperCase() && Number(payment.amount) === expectedAmount);
      }
      if (isFreeTrial && !paymentCaptured && Math.abs(Number(existingOperation.amount) - amount) >= 0.01) {
        throw new AppError("This open trial-upgrade checkout uses an outdated trial price. Cancel it, then start the upgrade again to see the current charge.", 409);
      }
      if (existingOperation.status === "authorized" && paymentCaptured) {
        await reconcileImmediatePlanUpgrade({ organizationId, operationId: existingOperation.id });
        return { operationId: existingOperation.id, authorized: true, plan: { id: target.id, code: target.code, name: target.name } };
      }
      return {
        operationId: existingOperation.id, orderId: existingOperation.razorpayOrderId, subscriptionId: existingOperation.razorpaySubscriptionId,
        keyId: existingOperation.razorpayOrderId && existingOperation.razorpaySubscriptionId ? getRazorpayKeyId() : null,
        amountToday: Number(existingOperation.amount), proratedAmount: Number(existingOperation.amount), baseAmountToday: Number(existingOperation.taxableAmount), taxAmountToday: Number(existingOperation.taxAmount),
        currency: existingOperation.currency, billingInterval: existingOperation.billingInterval,
        recurringPrice: Number(saved.targetPrice), recurringTax: Number(saved.targetTaxAmount),
        recurringGrossAmount: Number(saved.targetGrossAmount), effectiveAt: existingOperation.startAt,
        fullTermCharge: saved.fullTermCharge === true,
        trialProration,
        paymentCaptured,
        replacementAuthorizationRequired: existingOperation.status !== "reconciliation_required",
        prefill: organization.users[0] ? { name: organization.users[0].name, email: organization.users[0].email, contact: organization.users[0].phone } : undefined,
        plan: { id: target.id, code: target.code, name: target.name },
      };
    }
    const taxedPlan = await ensureTaxedRazorpayPlanPrice(target, price, organization.billingCountry);
    const razorpayPlanId = taxedPlan.razorpayPlanId;
    const basePart = isFreeTrial
      ? trialProration
        ? calculateTrialUpgradeAmount({ targetPrice: targetTax.taxableAmount, trialStart: periodStart, trialEnd: periodEnd, now, currency, targetInterval: billingInterval as "monthly" | "yearly" })
        : targetTax.taxableAmount
      : calculateProratedUpgradeAmount({ currentPrice: sourceBase, targetPrice: targetTax.taxableAmount, currentStart: periodStart, currentEnd: periodEnd, currency, currentInterval: current.billingInterval as "monthly" | "yearly", targetInterval: billingInterval as "monthly" | "yearly" });
    const taxPart = Math.max(0, amount - basePart);
    const inPlace = !isFreeTrial && !prepaidSource && !offerId && billingInterval === current.billingInterval &&
      Boolean(remote && !remote.cancel_at_cycle_end) && await isEligibleInternationalCard(current);
    if (confirmInPlaceOperationId) throw new AppError("The plan change review has expired. Start the change again.", 409);

    // Collect and verify the prorated payment before changing entitlements.
    const row = await prisma.organizationBillingOperation.create({ data: {
      organizationId, operation: "upgrade_now", status: "creating", sourceSubscriptionId: current.razorpaySubscriptionId,
      targetPlanId: target.id, currency, billingInterval, amount, taxableAmount: basePart, taxRateBps: targetTax.taxRateBps, taxAmount: taxPart, grossAmount: amount, taxJurisdiction: targetTax.taxJurisdiction, startAt: effectiveAt, expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS),
      razorpayPlanId,
      metadata: { targetPrice: Number(price.amount), targetTaxableAmount: targetTax.taxableAmount, targetTaxRateBps: targetTax.taxRateBps, targetTaxAmount: targetTax.taxAmount, targetGrossAmount: targetTax.grossAmount, currentPeriodEnd: effectiveAt.toISOString(), isFreeTrial, sourcePrepaidFuture: Boolean(prepaidSource), activateDuringTrial: isFreeTrial, fullTermCharge: isFreeTrial && !trialProration, trialProration, ...(inPlace ? { inPlace: true } : { singleCheckoutUpgrade: true }), ...(offerId ? { offerId } : {}) },
    } });
    if (inPlace) {
      await prisma.organizationBillingOperation.update({ where: { id: row.id }, data: { status: "pending" } });
      return { inPlaceReview: true, operationId: row.id, amountToday: amount, baseAmountToday: basePart, taxAmountToday: taxPart,
        currency, billingInterval, recurringPrice: Number(price.amount), recurringTax: targetTax.taxAmount,
        recurringGrossAmount: targetTax.grossAmount, effectiveAt, plan: { id: target.id, code: target.code, name: target.name } };
    }
    try {
      const subscription = await createRazorpayReplacementSubscriptionForUpgrade({
        planId: razorpayPlanId, operationId: row.id, organizationId, targetPlanId: target.id,
        billingInterval, startAt: effectiveAt, upfrontAmount: amountToRazorpaySubunits(amount, currency),
        upfrontDescription: `${target.name} upgrade through renewal`, currency,
      });
      if (typeof subscription?.id !== "string" || !subscription.id.startsWith("sub_")) throw new AppError("Razorpay returned an invalid upgrade subscription reference.", 502);
      await prisma.organizationBillingOperation.update({ where: { id: row.id }, data: { status: "pending", razorpaySubscriptionId: subscription.id } });
      if (offerId) await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "accepted" } });
      const prefillUser = organization.users[0];
      return { operationId: row.id, singleCheckoutUpgrade: true, subscriptionId: subscription.id, keyId: getRazorpayKeyId(), amountToday: amount, proratedAmount: amount, fullTermCharge: isFreeTrial && !trialProration, trialProration, baseAmountToday: basePart, taxAmountToday: taxPart, currency, billingInterval, recurringPrice: Number(price.amount), recurringTax: targetTax.taxAmount, recurringGrossAmount: targetTax.grossAmount, effectiveAt, prefill: prefillUser ? { name: prefillUser.name, email: prefillUser.email, contact: prefillUser.phone } : undefined, plan: { id: target.id, code: target.code, name: target.name } };
    } catch (error) {
      await prisma.organizationBillingOperation.update({ where: { id: row.id }, data: { status: "reconciliation_required" } }).catch(() => undefined);
      if (offerId) await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "accepted" } }).catch(() => undefined);
      throw error;
    }
  }
  // A currency or interval change, or an upgrade scheduled at renewal, uses a replacement mandate that starts at the current period boundary.
  if (current.razorpaySubscriptionId.startsWith("sub_")) {
    const live = await fetchRazorpaySubscription(current.razorpaySubscriptionId);
    if (!["active", "authenticated"].includes(String(live.status)) || live.cancel_at_cycle_end || current.cancelAtCycleEnd) {
      throw new AppError("The current subscription cannot be changed at renewal while it is inactive or cancelled.", 409);
    }
    const open = await prisma.organizationBillingOperation.findFirst({ where: {
        organizationId, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] },
      } });
    // Razorpay does not permit plan updates on subscriptions authenticated
    // with domestic cards. Only use the in-place schedule API for an
    // international card that Razorpay confirms is eligible; all other
    // payment methods use a replacement mandate and end the source only after
    // the replacement is authorized.
    let inPlaceEligible = currency === current.currency && await isEligibleInternationalCard(current);
    if (open) {
      const openMetadata = (open.metadata ?? {}) as Record<string, unknown>;
      const sameScheduledChange = open.operation === "scheduled_plan_change" &&
        open.sourceSubscriptionId === current.razorpaySubscriptionId && open.targetPlanId === target.id &&
        open.currency === currency && open.billingInterval === billingInterval;
      if (!sameScheduledChange) throw new AppError("Resolve the open billing operation before scheduling another change.", 409);
      if (openMetadata.inPlaceScheduled === true && ["authorized", "reconciliation_required"].includes(open.status)) {
        const reconciled = await reconcileInPlaceScheduledChange(open, current.razorpayPlanId);
        if (reconciled === "authorized") {
          return { authorized: true, operationId: open.id, startAt: open.startAt, plan: { id: target.id, name: target.name, code: target.code } };
        }
        // The provider confirms the previous in-place update did not apply.
        // Fall back to a single replacement checkout instead of repeating it.
        inPlaceEligible = false;
      } else if (open.status === "authorized") {
        return { authorized: true, operationId: open.id, startAt: open.startAt, plan: { id: target.id, name: target.name, code: target.code } };
      } else if (open.status === "reconciliation_required") {
        throw new AppError("The replacement subscription has an uncertain provider result. Keep the current plan in place and retry reconciliation before opening another checkout.", 409);
      } else if (["creating", "pending"].includes(open.status)) {
        // createDeferredSubscription will reuse the known pending Razorpay
        // subscription or fail closed if provider creation is still uncertain.
        inPlaceEligible = false;
      } else {
        throw new AppError("Resolve the open billing operation before scheduling another change.", 409);
      }
    }
    if (live.has_scheduled_changes) throw new AppError("A provider plan change is already scheduled. Cancel it before making another change.", 409);
    if (inPlaceEligible) {
      const price = offer?.plan.prices[0] ?? await prisma.planPrice.findUnique({
        where: { planId_billingInterval_currency: { planId: target.id, billingInterval, currency } },
      });
      if (!price) throw new AppError("This plan price is not configured.", 409);
      const taxed = await ensureTaxedRazorpayPlanPrice(target, price, organization.billingCountry);
      if (offer && (Number(offer.grossAmount) !== taxed.grossAmount || offer.taxJurisdiction !== taxed.taxJurisdiction)) {
        throw new AppError("The Enterprise offer tax snapshot changed. Request a refreshed offer.", 409);
      }
      const operation = await prisma.organizationBillingOperation.create({ data: {
        organizationId, operation: "scheduled_plan_change", status: "creating",
        sourceSubscriptionId: current.razorpaySubscriptionId, targetPlanId: target.id,
        currency, billingInterval, amount: taxed.grossAmount, taxableAmount: taxed.taxableAmount,
        taxRateBps: taxed.taxRateBps, taxAmount: taxed.taxAmount, grossAmount: taxed.grossAmount,
        taxJurisdiction: taxed.taxJurisdiction, razorpayPlanId: taxed.razorpayPlanId, startAt: accessEndsAt,
        metadata: { inPlaceScheduled: true, ...(offerId ? { offerId, offerAuthorizedAt: new Date().toISOString() } : {}) },
      } });
      try {
        const updated = await updateRazorpaySubscription(current.razorpaySubscriptionId, taxed.razorpayPlanId, "cycle_end");
        if (!updated?.has_scheduled_changes) throw new AppError("Razorpay has not confirmed the scheduled change. Refresh Billing before retrying.", updated?.has_scheduled_changes === false ? 409 : 502);
        await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "authorized" } });
        if (offerId) await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "accepted" } });
        return { authorized: true, operationId: operation.id, startAt: accessEndsAt, plan: { id: target.id, name: target.name, code: target.code } };
      } catch (error) {
        // A definite provider rejection leaves the original subscription intact.
        const latest = await fetchRazorpaySubscription(current.razorpaySubscriptionId).catch(() => null);
        const rejected = error instanceof AppError && error.statusCode === 409 && latest &&
          latest.plan_id === current.razorpayPlanId && !latest.has_scheduled_changes;
        await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: {
          status: rejected ? "failed" : "reconciliation_required",
        } });
        if (!rejected) throw error;
        // Unsupported card changes can use the existing replacement flow.
      }
    }
  }
  return createDeferredSubscription(organizationId, actorId, planCode, currency, billingInterval, "scheduled_plan_change", offerId);
}

async function finalizeSinglePaymentTrialUpgrade(input: { organizationId: string; operationId: string; orderId: string; paymentId: string }) {
  const operation = await prisma.organizationBillingOperation.findUnique({ where: { id: input.operationId }, include: { targetPlan: true } });
  const metadata = (operation?.metadata ?? {}) as Record<string, unknown>;
  if (!operation || operation.organizationId !== input.organizationId || operation.operation !== "upgrade_now" ||
      operation.razorpayOrderId !== input.orderId || metadata.singlePaymentUpgrade !== true ||
      metadata.abortRequested === true || !operation.targetPlanId || !operation.razorpayPlanId) {
    throw new AppError("This upgrade is no longer available. Refresh Billing before retrying.", 409);
  }
  if (operation.status === "completed") return { status: "completed", planName: operation.targetPlan?.name };
  const expectedAmount = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
  const [order, payment, source] = await Promise.all([
    fetchRazorpayOrder(input.orderId), fetchRazorpayPayment(input.paymentId),
    operation.sourceSubscriptionId ? prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId } }) : null,
  ]);
  if (!source || source.organizationId !== input.organizationId || !operation.startAt ||
      order.receipt !== operation.id || order.notes?.supportmi_operation_id !== operation.id ||
      order.notes?.supportmi_organization_id !== input.organizationId || order.notes?.supportmi_plan_id !== operation.targetPlanId ||
      order.currency !== operation.currency || Number(order.amount) !== expectedAmount || payment.order_id !== input.orderId ||
      payment.status !== "captured" || Number(payment.amount_refunded ?? 0) !== 0 || payment.currency !== operation.currency || Number(payment.amount) !== expectedAmount) {
    throw new AppError("Razorpay has not confirmed the prorated upgrade payment yet.", 409);
  }
  await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: {
    status: "payment_captured", metadata: { ...metadata, prorationPaymentCaptured: true, upfrontPaymentId: input.paymentId },
  } });
  const replacementAuthorization = await ensureTrialUpgradeReplacementAuthorization(operation);
  return {
    status: "authorization_required", replacementAuthorizationRequired: true,
    paymentCaptured: true, operationId: operation.id,
    subscriptionId: replacementAuthorization.subscriptionId,
    keyId: getRazorpayKeyId(), startAt: operation.startAt,
    recurringGrossAmount: Number(metadata.targetGrossAmount), currency: operation.currency,
    billingInterval: operation.billingInterval, planName: operation.targetPlan?.name,
  };
}

async function ensureTrialUpgradeReplacementAuthorization(operation: any) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${operation.id}, 0))`;
    const current = await tx.organizationBillingOperation.findUnique({ where: { id: operation.id } });
    if (!current || current.status === "cancelled" || (current.metadata as Record<string, unknown> | null)?.abortRequested) {
      throw new AppError("This upgrade is being cancelled. Refresh Billing before continuing.", 409);
    }
    if (current.razorpaySubscriptionId) return { subscriptionId: current.razorpaySubscriptionId };
    if (!current.razorpayPlanId || !current.targetPlanId || !current.startAt) {
      throw new AppError("The replacement subscription details are incomplete. Contact SupportMi before retrying.", 409);
    }
    const replacement = await createRazorpayReplacementSubscriptionForUpgrade({
      planId: current.razorpayPlanId, operationId: current.id,
      organizationId: current.organizationId, targetPlanId: current.targetPlanId,
      billingInterval: current.billingInterval, startAt: current.startAt,
    });
    if (typeof replacement?.id !== "string" || !replacement.id.startsWith("sub_")) {
      throw new AppError("Razorpay returned an invalid replacement subscription reference.", 502);
    }
    const metadata = (current.metadata ?? {}) as Record<string, unknown>;
    await tx.organizationBillingOperation.update({ where: { id: current.id }, data: {
      razorpaySubscriptionId: replacement.id,
      metadata: { ...metadata, replacementAuthorizationRequired: true, prorationPaymentCaptured: true },
    } });
    return { subscriptionId: replacement.id };
  }, { timeout: 30_000, maxWait: 10_000 });
}

export async function verifyImmediatePlanUpgrade(input: { organizationId: string; operationId: string; orderId?: string; paymentId?: string; orderSignature?: string; subscriptionId?: string; subscriptionPaymentId?: string; subscriptionSignature?: string }) {
  const operation = await prisma.organizationBillingOperation.findFirst({ where: { id: input.operationId, organizationId: input.organizationId, operation: "upgrade_now" } });
  if (!operation) throw new AppError("Upgrade payment was not found.", 404);
  const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
  if (metadata.singlePaymentUpgrade === true && input.subscriptionId) {
    if (input.subscriptionId !== operation.razorpaySubscriptionId || !input.subscriptionPaymentId ||
        !input.subscriptionSignature || !verifySubscriptionSignature(input.subscriptionPaymentId, input.subscriptionId, input.subscriptionSignature)) {
      throw new AppError("Razorpay could not verify the upgrade mandate.", 400);
    }
    if (operation.razorpaySubscriptionId !== input.subscriptionId || !input.subscriptionPaymentId || !input.subscriptionSignature ||
        !verifySubscriptionSignature(input.subscriptionPaymentId, input.subscriptionId, input.subscriptionSignature) || !operation.razorpayOrderId) {
      throw new AppError("Razorpay could not verify the upgrade mandate.", 400);
    }
    const payments = await fetchRazorpayOrderPayments(operation.razorpayOrderId);
    const expected = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
    const upfront = (Array.isArray(payments?.items) ? payments.items : []).find((payment: any) =>
      payment.status === "captured" && Number(payment.amount_refunded ?? 0) === 0 &&
      String(payment.currency).toUpperCase() === operation.currency.toUpperCase() && Number(payment.amount) === expected);
    if (!upfront?.id) throw new AppError("Razorpay has not confirmed the prorated upgrade payment.", 409);
    return finalizeImmediatePlanUpgrade({ organizationId: input.organizationId, operationId: input.operationId,
      orderId: operation.razorpayOrderId, paymentId: upfront.id,
      subscriptionId: input.subscriptionId, subscriptionPaymentId: input.subscriptionPaymentId });
  }
  if (metadata.singleCheckoutUpgrade === true) {
    if (!input.subscriptionId || !input.subscriptionPaymentId || !input.subscriptionSignature) throw new AppError("Razorpay did not return the complete subscription authorization.", 400);
    if (input.subscriptionId !== operation.razorpaySubscriptionId || !verifySubscriptionSignature(input.subscriptionPaymentId, input.subscriptionId, input.subscriptionSignature)) {
      throw new AppError("Razorpay could not verify the replacement subscription authorization.", 400);
    }
    return finalizeImmediatePlanUpgrade({ organizationId: input.organizationId, operationId: input.operationId, paymentId: input.paymentId, subscriptionId: input.subscriptionId, subscriptionPaymentId: input.subscriptionPaymentId });
  }
  if (!input.orderId || !input.paymentId || !input.orderSignature || !await verifyOrderSignature(input.orderId, input.paymentId, input.orderSignature)) throw new AppError("Razorpay could not verify the prorated upgrade payment.", 400);
  if (!input.subscriptionId && !input.subscriptionPaymentId && !input.subscriptionSignature) {
    return finalizeSinglePaymentTrialUpgrade({ organizationId: input.organizationId, operationId: input.operationId, orderId: input.orderId, paymentId: input.paymentId });
  }
  if (!input.subscriptionId || !input.subscriptionPaymentId || !input.subscriptionSignature) throw new AppError("Razorpay did not return the complete replacement authorization.", 400);
  if (!verifySubscriptionSignature(input.subscriptionPaymentId, input.subscriptionId, input.subscriptionSignature)) throw new AppError("Razorpay could not verify the replacement subscription authorization.", 400);
  return finalizeImmediatePlanUpgrade({ organizationId: input.organizationId, operationId: input.operationId, orderId: input.orderId, paymentId: input.paymentId, subscriptionId: input.subscriptionId, subscriptionPaymentId: input.subscriptionPaymentId });
}

async function validateOfferForOperation(operation: any, client: any = prisma) {
  const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
  const offerId = typeof metadata.offerId === "string" ? metadata.offerId : null;
  if (!offerId) return null;
  const offer = await client.organizationPlanOffer.findFirst({
    where: { id: offerId, organizationId: operation.organizationId, planId: operation.targetPlanId, status: { in: ["offered", "accepted"] } },
    include: { plan: { include: { prices: { where: { currency: operation.currency, billingInterval: operation.billingInterval }, take: 1 } } } },
  });
  const price = offer?.plan.prices[0];
  const expectedTaxable = operation.operation === "upgrade_now" ? Number(metadata.targetTaxableAmount) : Number(operation.taxableAmount);
  const expectedTaxRate = operation.operation === "upgrade_now" ? Number(metadata.targetTaxRateBps) : operation.taxRateBps;
  const expectedTax = operation.operation === "upgrade_now" ? Number(metadata.targetTaxAmount) : Number(operation.taxAmount);
  const expectedGross = operation.operation === "upgrade_now" ? Number(metadata.targetGrossAmount) : Number(operation.grossAmount);
  const providerAcceptedAt = Date.parse(String(metadata.offerAuthorizedAt ?? metadata.providerAuthorizedAt ?? ""));
  const wasAuthorizedBeforeExpiry = Boolean(offer && operation.createdAt <= offer.expiresAt && Number.isFinite(providerAcceptedAt) && providerAcceptedAt <= offer.expiresAt.getTime());
  if (!offer || !price || !offer.plan.isActive || offer.plan.isPublic || offer.currency !== operation.currency || offer.billingInterval !== operation.billingInterval ||
      Number(offer.baseAmount) !== Number(price.amount) || Number(offer.taxableAmount) !== expectedTaxable || offer.taxRateBps !== expectedTaxRate ||
      Number(offer.taxAmount) !== expectedTax || Number(offer.grossAmount) !== expectedGross || offer.taxJurisdiction !== operation.taxJurisdiction ||
      (offer.expiresAt <= new Date() && !wasAuthorizedBeforeExpiry)) {
    throw new AppError("The Enterprise offer is expired or no longer matches this billing operation. Contact SupportMi before retrying.", 409);
  }
  return offer;
}

async function finalizeImmediatePlanUpgrade(input: { organizationId: string; operationId: string; orderId?: string; paymentId?: string; subscriptionId: string; subscriptionPaymentId: string }) {
  const operation = await prisma.organizationBillingOperation.findUnique({ where: { id: input.operationId }, include: { targetPlan: true } });
  if (!operation || operation.organizationId !== input.organizationId || (operation.razorpayOrderId && operation.razorpayOrderId !== input.orderId) || operation.razorpaySubscriptionId !== input.subscriptionId || operation.operation !== "upgrade_now") throw new AppError("Upgrade payment was not found.", 404);
  if (operation.status === "completed") return { status: "completed", planName: operation.targetPlan?.name };
  if (operation.status === "cancelled" || (operation.metadata as Record<string, unknown> | null)?.abortRequested) throw new AppError("This upgrade checkout is being cancelled. Reconcile the refund before starting another change.", 409);
  const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
  const offer = await validateOfferForOperation(operation);
  const singleCheckout = metadata.singleCheckoutUpgrade === true;
  const [order, orderPayment, source, replacement, subscriptionPayment, upfrontPayment] = await Promise.all([
    singleCheckout || !input.orderId ? Promise.resolve(null) : fetchRazorpayOrder(input.orderId),
    singleCheckout || !input.orderId || !input.paymentId ? Promise.resolve(null) : fetchRazorpayPayment(input.paymentId),
    prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId! } }),
    fetchRazorpaySubscription(input.subscriptionId), fetchRazorpayPayment(input.subscriptionPaymentId),
    singleCheckout ? resolveCapturedSubscriptionUpfrontPayment({ subscriptionId: input.subscriptionId, amount: Number(operation.amount), currency: operation.currency, candidatePaymentId: input.subscriptionPaymentId }) : Promise.resolve(null),
  ]);
  const expectedProration = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
  const orderMatches = singleCheckout
    ? Boolean(upfrontPayment)
    : Boolean(order && orderPayment && input.orderId && input.paymentId && order.receipt === operation.id && order.notes?.supportmi_operation_id === operation.id && order.notes?.supportmi_organization_id === input.organizationId && order.notes?.supportmi_plan_id === operation.targetPlanId && orderPayment.order_id === input.orderId && orderPayment.status === "captured" && orderPayment.currency === operation.currency && Number(orderPayment.amount) === expectedProration && Number(order.amount) === expectedProration && order.currency === operation.currency);
  if (!source || source.organizationId !== input.organizationId || !orderMatches) throw new AppError("Razorpay has not confirmed the prorated upgrade payment for this operation.", 409);
  if (!operation.razorpayPlanId || !operation.targetPlanId) throw new AppError("The target plan billing price is not ready.", 409);
  const expectedStartAt = operation.startAt ? Math.floor(operation.startAt.getTime() / 1000) : 0;
  const remoteStartAt = Number(replacement.start_at ?? replacement.charge_at ?? 0);
  const subscriptionPaymentConfirmed = subscriptionPayment?.subscription_id === input.subscriptionId && ["authorized", "captured", "refunded"].includes(String(subscriptionPayment.status));
  // For an upfront add-on with a future subscription start, Razorpay can
  // return the captured add-on payment from Checkout while the subscription
  // itself is already authenticated and has no payment_id yet. The signed
  // callback plus the independently verified add-on invoice and subscription
  // state are the confirmation in that case.
  const upfrontPaymentConfirmsCheckout = singleCheckout && upfrontPayment && subscriptionPayment?.id === upfrontPayment.id &&
    subscriptionPayment.status === "captured" && Number(subscriptionPayment.amount) === expectedProration &&
    String(subscriptionPayment.currency).toUpperCase() === operation.currency.toUpperCase();
  // Razorpay subscription authorization can return an authorized mandate
  // payment (including a temporary verification amount) before capture or
  // refund processing completes. The subscription status and signature are
  // the authorization evidence; requiring capture here rejects valid checkouts.
  if (replacement.id !== input.subscriptionId || replacement.plan_id !== operation.razorpayPlanId || replacement.notes?.supportmi_operation_id !== operation.id || replacement.notes?.supportmi_organization_id !== input.organizationId || replacement.notes?.supportmi_plan_id !== operation.targetPlanId || !["authenticated", "active"].includes(String(replacement.status)) || !expectedStartAt || Math.abs(remoteStartAt - expectedStartAt) > 120 || (singleCheckout && !upfrontPayment) || (!subscriptionPaymentConfirmed && !upfrontPaymentConfirmsCheckout)) {
    throw new AppError("Razorpay has not confirmed the replacement subscription and its scheduled start date.", 409);
  }
  const meta = metadata;
  const sourceIsFreeTrial = Boolean(meta.isFreeTrial);
  const recurringPrice = Number(meta.targetPrice);
  const recurringTaxableAmount = Number(meta.targetTaxableAmount);
  const recurringTaxRateBps = Number(meta.targetTaxRateBps);
  const recurringTaxAmount = Number(meta.targetTaxAmount);
  const recurringGrossAmount = Number(meta.targetGrossAmount);
  if (![recurringPrice, recurringTaxableAmount, recurringTaxRateBps, recurringTaxAmount, recurringGrossAmount].every(Number.isFinite)) throw new AppError("The target recurring price snapshot is unavailable. Contact support before retrying.", 409);
  await cancelPriorRenewalAfterPlanAuthorization(input.organizationId, operation.id);
  const quotaFailure = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${input.organizationId} FOR UPDATE`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${operation.id}, 0))`;
    const currentOperation = await tx.organizationBillingOperation.findUnique({ where: { id: operation.id } });
    if (currentOperation?.status === "completed") return;
    if (!currentOperation || currentOperation.status === "cancelled" || (currentOperation.metadata as Record<string, unknown> | null)?.abortRequested) {
      throw new AppError("This upgrade checkout is being cancelled. Reconcile the refund before starting another change.", 409);
    }
    try {
      const plan = await tx.plan.findUniqueOrThrow({ where: { id: operation.targetPlanId! } });
      await assertPlanQuota(input.organizationId, plan, tx);
    } catch (error) {
      if (!(error instanceof PlanQuotaError)) throw error;
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "reconciliation_required", metadata: { ...metadata, reason: "quota_exceeded_after_payment", violations: error.violations },
      } });
      return error;
    }
    const sourceIsLocalTrial = source.razorpaySubscriptionId.startsWith("trial_");
    const sourceIsPrepaidFuture = metadata.sourcePrepaidFuture === true && Boolean(source.currentStart && source.currentStart > new Date());
    if (!sourceIsLocalTrial && !source.cancelAtCycleEnd && source.status !== "cancelled" && source.status !== "expired") {
      await requestProviderPlanChangeCancellation(
        source.razorpaySubscriptionId,
        !(sourceIsFreeTrial || sourceIsPrepaidFuture),
        "The replacement is authorized and its proration is captured, but the current subscription could not be ended. Retry verification; do not authorize another payment.",
      );
    }
    // Keep the mandate authorization payment on the operation. The separate
    // proration payment is recorded in OrganizationSubscriptionCharge.
    await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "completed", paymentId: input.subscriptionPaymentId } });
    await tx.organizationSubscription.update({ where: { id: source.id }, data: { ...(sourceIsFreeTrial || sourceIsPrepaidFuture ? { status: "cancelled" } : {}), cancelAtCycleEnd: !(sourceIsFreeTrial || sourceIsPrepaidFuture) } });
    const replacementRow = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: input.subscriptionId } });
    const replacementData = {
      organizationId: input.organizationId, planId: operation.targetPlanId!, razorpaySubscriptionId: input.subscriptionId,
      razorpayPlanId: operation.razorpayPlanId!, currency: operation.currency, billingInterval: operation.billingInterval,
      price: recurringPrice, taxableAmount: recurringTaxableAmount, taxRateBps: recurringTaxRateBps,
      taxAmount: recurringTaxAmount, grossAmount: recurringGrossAmount, taxJurisdiction: operation.taxJurisdiction,
      status: String(replacement.status), currentStart: fromEpoch(replacement.start_at) ?? operation.startAt,
      currentEnd: fromEpoch(replacement.current_end) ?? (sourceIsFreeTrial ? operation.startAt : null), lastPaymentId: input.subscriptionPaymentId,
      paymentMethod: replacement.payment_method ?? null, cancelAtCycleEnd: false,
    };
    if (replacementRow) await tx.organizationSubscription.update({ where: { id: replacementRow.id }, data: replacementData });
    else await tx.organizationSubscription.create({ data: replacementData });
    await tx.organization.update({ where: { id: input.organizationId }, data: { planId: operation.targetPlanId!, isNew: false } });
    if (offer) await tx.organizationPlanOffer.update({ where: { id: offer.id }, data: { status: "completed" } });
    const prorationPaymentId = singleCheckout ? upfrontPayment!.id : input.paymentId!;
    await tx.organizationSubscriptionCharge.upsert({
      where: { razorpayEventId: `upgrade_proration:${operation.id}` },
      create: {
        razorpayEventId: `upgrade_proration:${operation.id}`, razorpayPaymentId: prorationPaymentId,
        organizationSubscriptionId: replacementRow?.id ?? (await tx.organizationSubscription.findUniqueOrThrow({ where: { razorpaySubscriptionId: input.subscriptionId }, select: { id: true } })).id,
        organizationId: input.organizationId, currency: operation.currency, taxJurisdiction: operation.taxJurisdiction,
        taxRateBps: operation.taxRateBps, taxableAmount: operation.taxableAmount, taxAmount: operation.taxAmount,
        grossAmount: operation.grossAmount, amountCharged: Number(operation.amount),
        taxCollected: Number(operation.taxAmount) > 0, chargedAt: new Date(),
      },
      update: {},
    });
  }, { timeout: 60_000, maxWait: 10_000 });
  if (quotaFailure) throw quotaFailure;
  return { status: "completed", planName: operation.targetPlan?.name, amountPaid: Number(operation.amount), recurringGrossAmount, currency: operation.currency };
}

export async function abortImmediatePlanUpgrade(input: { organizationId: string; operationId: string }) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.operationId}, 0))`;
    const operation = await tx.organizationBillingOperation.findUnique({ where: { id: input.operationId } });
    if (!operation || operation.organizationId !== input.organizationId || operation.operation !== "upgrade_now") throw new AppError("Immediate upgrade operation was not found.", 404);
    if (operation.status === "completed") throw new AppError("This upgrade is already complete and cannot be aborted.", 409);
    if (operation.status === "cancelled") return { status: "cancelled", refunded: false };
    const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
    if (metadata.inPlace === true) {
      if (operation.status !== "pending") throw new AppError("This plan change may have reached Razorpay. Reconcile it before cancelling.", 409);
      const cancelled = await tx.organizationBillingOperation.updateMany({ where: { id: operation.id, status: "pending" }, data: { status: "cancelled" } });
      if (!cancelled.count) throw new AppError("This plan change may have reached Razorpay. Reconcile it before cancelling.", 409);
      return { status: "cancelled", refunded: false };
    }
    if (metadata.singleCheckoutUpgrade === true) {
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "reconciliation_required", metadata: { ...metadata, abortRequested: true },
      } });
      if (!operation.razorpaySubscriptionId) throw new AppError("This checkout is missing its Razorpay subscription reference. SupportMi must reconcile it before cancellation.", 409);
      let replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
      if (!["cancelled", "expired"].includes(String(replacement.status))) {
        try { await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false }); }
        catch (error) {
          replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
          if (!replacement || !["cancelled", "expired"].includes(String(replacement.status))) throw error;
        }
        replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
        if (!["cancelled", "expired"].includes(String(replacement.status))) throw new AppError("Razorpay has not confirmed cancellation of this upgrade checkout. Retry reconciliation.", 409);
      }
      const upfront = await resolveCapturedSubscriptionUpfrontPayment({
        subscriptionId: operation.razorpaySubscriptionId, amount: Number(operation.amount), currency: operation.currency,
        candidatePaymentId: operation.paymentId ?? replacement.payment_id,
      });
      let refunded = false;
      let refundPending = false;
      if (upfront) {
        const payment = await fetchRazorpayPayment(upfront.id);
        const expected = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
        if ((payment.subscription_id !== operation.razorpaySubscriptionId && upfront.invoice?.subscription_id !== operation.razorpaySubscriptionId) || payment.status !== "captured" ||
            Number(payment.amount) !== expected || String(payment.currency).toUpperCase() !== operation.currency.toUpperCase()) {
          throw new AppError("The upfront charge does not match this upgrade. SupportMi must reconcile it before cancellation.", 409);
        }
        if (Number(payment.amount_refunded ?? 0) >= expected) refunded = true;
        else {
          const refund = await razorpayRequest<any>(`/payments/${encodeURIComponent(upfront.id)}/refund`, "POST", {
            amount: expected - Number(payment.amount_refunded ?? 0),
            notes: { supportmi_operation_id: operation.id, supportmi_organization_id: input.organizationId, supportmi_type: "upgrade_abort" },
          });
          if (refund.status === "processed") refunded = true;
          else if (["pending", "processing"].includes(String(refund.status))) refundPending = true;
          else throw new AppError("Razorpay did not confirm the upgrade refund. Retry reconciliation before starting another change.", 409);
        }
      }
      if (refundPending) {
        await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
          status: "reconciliation_required", metadata: { ...metadata, abortRequested: true, abortRefundStatus: "pending" },
        } });
        return { status: "refund_pending", refunded: false, amount: Number(operation.amount), currency: operation.currency };
      }
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "cancelled", metadata: { ...metadata, abortRequested: true, abortRefundStatus: refunded ? "confirmed" : "not_needed" },
      } });
      const offerId = typeof metadata.offerId === "string" ? metadata.offerId : null;
      if (offerId) {
        const offer = await tx.organizationPlanOffer.findFirst({ where: { id: offerId, organizationId: input.organizationId } });
        if (offer?.status === "accepted") await tx.organizationPlanOffer.update({ where: { id: offerId }, data: { status: offer.expiresAt > new Date() ? "offered" : "expired" } });
      }
      return { status: "cancelled", refunded, singleCheckoutUpgrade: true };
    }
    if (!operation.razorpayOrderId) {
      throw new AppError("This checkout has incomplete provider references. SupportMi must reconcile it before cancellation.", 409);
    }
    if (metadata.singlePaymentUpgrade === true) {
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "reconciliation_required", metadata: { ...metadata, abortRequested: true },
      } });
      // A mandate may already have been created after the order was paid.
      // Confirm its cancellation before refunding the order or closing the operation.
      if (operation.razorpaySubscriptionId) await cancelRazorpayForPlatformOverride(operation.razorpaySubscriptionId);
      const expectedAmount = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
      const [order, orderPayments] = await Promise.all([
        fetchRazorpayOrder(operation.razorpayOrderId), fetchRazorpayOrderPayments(operation.razorpayOrderId),
      ]);
      if (order.receipt !== operation.id || order.notes?.supportmi_operation_id !== operation.id ||
          order.notes?.supportmi_organization_id !== input.organizationId || order.notes?.supportmi_plan_id !== operation.targetPlanId ||
          Number(order.amount) !== expectedAmount || String(order.currency).toUpperCase() !== operation.currency.toUpperCase()) {
        throw new AppError("The single-payment order does not match this upgrade. SupportMi must reconcile it before cancellation.", 409);
      }
      const attempts = (Array.isArray(orderPayments?.items) ? orderPayments.items : []).filter((payment: any) =>
        ["authorized", "captured", "partially_refunded", "refunded"].includes(String(payment.status)));
      if (attempts.length > 1) throw new AppError("Razorpay returned multiple payment attempts. SupportMi must reconcile them before cancellation.", 409);
      let refunded = false;
      let refundPending = false;
      if (attempts[0]) {
        const payment = await fetchRazorpayPayment(attempts[0].id);
        if (payment.order_id !== operation.razorpayOrderId || Number(payment.amount) !== expectedAmount ||
            String(payment.currency).toUpperCase() !== operation.currency.toUpperCase()) {
          throw new AppError("The single-payment details do not match this upgrade. Reconcile before cancelling.", 409);
        }
        if (payment.status === "authorized") {
          try { await razorpayRequest(`/payments/${encodeURIComponent(payment.id)}/void`, "POST", {}); }
          catch (error) {
            const latest = await fetchRazorpayPayment(payment.id).catch(() => null);
            if (!latest || !["failed", "voided"].includes(String(latest.status))) throw error;
          }
        } else if (Number(payment.amount_refunded ?? 0) >= expectedAmount) {
          refunded = true;
        } else if (["captured", "partially_refunded"].includes(String(payment.status))) {
          const refund = await razorpayRequest<any>(`/payments/${encodeURIComponent(payment.id)}/refund`, "POST", {
            amount: expectedAmount - Number(payment.amount_refunded ?? 0),
            notes: { supportmi_operation_id: operation.id, supportmi_organization_id: input.organizationId, supportmi_type: "upgrade_abort" },
          });
          if (refund.status === "processed") refunded = true;
          else if (["pending", "processing"].includes(String(refund.status))) refundPending = true;
          else throw new AppError("Razorpay did not confirm the upgrade refund. Retry reconciliation before starting another change.", 409);
        }
      }
      if (refundPending) {
        await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
          status: "reconciliation_required", metadata: { ...metadata, abortRequested: true, abortRefundStatus: "pending" },
        } });
        return { status: "refund_pending", refunded: false, singlePaymentUpgrade: true, amount: Number(operation.amount), currency: operation.currency };
      }
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "cancelled", metadata: { ...metadata, abortRequested: true, abortRefundStatus: refunded ? "confirmed" : "not_needed" },
      } });
      return { status: "cancelled", refunded, singlePaymentUpgrade: true };
    }
    if (!operation.razorpaySubscriptionId) throw new AppError("This checkout has incomplete provider references. SupportMi must reconcile it before cancellation.", 409);
    await tx.organizationBillingOperation.update({
      where: { id: operation.id },
      data: { status: "reconciliation_required", metadata: { ...metadata, abortRequested: true } },
    });

    let replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
    if (!["cancelled", "expired"].includes(String(replacement.status))) {
      if (String(replacement.status) === "completed") throw new AppError("Razorpay has already completed the replacement subscription. Contact SupportMi to reconcile it.", 409);
      try {
        await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
      } catch (error) {
        replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
        if (!replacement || !["cancelled", "expired"].includes(String(replacement.status))) throw error;
      }
      replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
      if (!["cancelled", "expired"].includes(String(replacement.status))) throw new AppError("Razorpay has not confirmed cancellation of the replacement subscription yet. Retry reconciliation.", 409);
    }

    const expectedAmount = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
    const [order, orderPayments] = await Promise.all([
      fetchRazorpayOrder(operation.razorpayOrderId), fetchRazorpayOrderPayments(operation.razorpayOrderId),
    ]);
    if (order.receipt !== operation.id || order.notes?.supportmi_operation_id !== operation.id ||
        order.notes?.supportmi_organization_id !== input.organizationId || order.notes?.supportmi_plan_id !== operation.targetPlanId ||
        Number(order.amount) !== expectedAmount || String(order.currency).toUpperCase() !== operation.currency.toUpperCase()) {
      throw new AppError("The proration order does not match this upgrade. SupportMi must reconcile it before cancellation.", 409);
    }
    const payableAttempts = (Array.isArray(orderPayments?.items) ? orderPayments.items : []).filter((payment: any) =>
      ["authorized", "captured", "partially_refunded", "refunded"].includes(String(payment.status)));
    if (payableAttempts.length > 1) throw new AppError("Razorpay returned multiple authorized or captured proration payments. SupportMi must reconcile them before cancellation.", 409);

    let refundPending = false;
    let refundedAmount = 0;
    let payment = payableAttempts[0];
    if (payment) {
      if (payment.order_id !== operation.razorpayOrderId || String(payment.currency).toUpperCase() !== operation.currency.toUpperCase() || Number(payment.amount) !== expectedAmount) {
        throw new AppError("The captured proration payment does not match this upgrade. SupportMi must reconcile it before cancellation.", 409);
      }
      let providerPayment = await fetchRazorpayPayment(payment.id);
      const amountRefunded = Number(providerPayment.amount_refunded ?? 0);
      if (providerPayment.order_id !== operation.razorpayOrderId || Number(providerPayment.amount) !== expectedAmount ||
          String(providerPayment.currency).toUpperCase() !== operation.currency.toUpperCase()) {
        throw new AppError("The provider payment details do not match this upgrade. SupportMi must reconcile it before cancellation.", 409);
      }
      if (providerPayment.status === "authorized") {
        try { await razorpayRequest(`/payments/${encodeURIComponent(payment.id)}/void`, "POST", {}); }
        catch (error) {
          providerPayment = await fetchRazorpayPayment(payment.id).catch(() => null);
          if (!providerPayment || !["failed", "voided"].includes(String(providerPayment.status))) throw error;
        }
        providerPayment = await fetchRazorpayPayment(payment.id);
        if (!["failed", "voided"].includes(String(providerPayment.status))) throw new AppError("Razorpay has not confirmed the proration authorization was voided. Retry reconciliation.", 409);
        payment = null;
      } else if (amountRefunded >= expectedAmount) {
        refundedAmount = Number(operation.amount);
      } else {
        const refunds = await fetchRazorpayPaymentRefunds(payment.id);
        const matchingRefunds = (Array.isArray(refunds?.items) ? refunds.items : []).filter((refund: any) => refund.notes?.supportmi_operation_id === operation.id);
        const pendingRefund = matchingRefunds.find((refund: any) => ["pending", "processing"].includes(String(refund.status)));
        const processedAmount = matchingRefunds.filter((refund: any) => refund.status === "processed").reduce((sum: number, refund: any) => sum + Number(refund.amount ?? 0), 0);
        if (pendingRefund) {
          refundPending = true;
        } else if (amountRefunded + processedAmount >= expectedAmount) {
          refundedAmount = Number(operation.amount);
        } else if (["captured", "partially_refunded"].includes(String(providerPayment.status))) {
          const refundAmount = expectedAmount - amountRefunded - processedAmount;
          if (refundAmount > 0) {
            const refund = await razorpayRequest<any>(`/payments/${encodeURIComponent(payment.id)}/refund`, "POST", {
              amount: refundAmount, notes: { supportmi_operation_id: operation.id, supportmi_organization_id: input.organizationId, supportmi_type: "upgrade_abort" },
            });
            const refundState = String(refund.status ?? "pending");
            if (refundState === "processed") refundedAmount = Number(operation.amount);
            else if (["pending", "processing"].includes(refundState)) refundPending = true;
            else throw new AppError("Razorpay did not confirm the proration refund. Retry reconciliation before starting another billing change.", 409);
          }
        } else {
          throw new AppError("The proration payment is in an uncertain provider state. Reconcile it before cancelling the upgrade.", 409);
        }
      }
    }

    if (operation.sourceSubscriptionId) {
      const source = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
      if (source.cancel_at_cycle_end) {
        try { await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/resume`, "POST", { resume_at: "now" }); }
        catch (error) {
          const resumed = await fetchRazorpaySubscription(operation.sourceSubscriptionId).catch(() => null);
          if (!resumed || resumed.cancel_at_cycle_end) throw error;
        }
        const resumed = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
        if (resumed.cancel_at_cycle_end) throw new AppError("The source subscription is still scheduled to end. Retry reconciliation before considering this upgrade cancelled.", 409);
      }
      await tx.organizationSubscription.updateMany({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId }, data: { cancelAtCycleEnd: false } });
    }

    const latestMetadata = (operation.metadata ?? {}) as Record<string, unknown>;
    if (refundPending) {
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: "reconciliation_required",
        metadata: { ...latestMetadata, abortRequested: true, abortRefundStatus: "pending" },
      } });
      return { status: "refund_pending", refunded: false, amount: Number(operation.amount), currency: operation.currency };
    }

    await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
      status: "cancelled",
      metadata: { ...latestMetadata, abortRequested: true, abortRefundStatus: payment ? "confirmed" : "not_needed" },
    } });
    const offerId = typeof latestMetadata.offerId === "string" ? latestMetadata.offerId : null;
    if (offerId) {
      const offer = await tx.organizationPlanOffer.findFirst({ where: { id: offerId, organizationId: input.organizationId } });
      if (offer?.status === "accepted") await tx.organizationPlanOffer.update({ where: { id: offerId }, data: { status: offer.expiresAt > new Date() ? "offered" : "expired" } });
    }
    return { status: "cancelled", refunded: Boolean(payment), amount: refundedAmount, currency: operation.currency };
  }, { timeout: 90_000, maxWait: 10_000 });
}

export async function reconcileImmediatePlanUpgrade(input: { organizationId: string; operationId: string }) {
  const operation = await prisma.organizationBillingOperation.findFirst({ where: { id: input.operationId, organizationId: input.organizationId, operation: "upgrade_now" } });
  if (!operation) throw new AppError("Immediate upgrade operation was not found.", 404);
  if (operation.status === "completed") return { status: "completed" };
  const metadata = (operation.metadata ?? {}) as Record<string, unknown>;
  if (metadata.singleCheckoutUpgrade === true) {
    if (metadata.abortRequested === true) return abortImmediatePlanUpgrade(input);
    if (!operation.razorpaySubscriptionId) throw new AppError("The single-checkout upgrade is missing its Razorpay subscription reference.", 409);
    const replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
    const upfront = await resolveCapturedSubscriptionUpfrontPayment({
      subscriptionId: operation.razorpaySubscriptionId, amount: Number(operation.amount),
      currency: operation.currency, candidatePaymentId: operation.paymentId ?? replacement.payment_id,
    });
    if (!upfront) throw new AppError("Razorpay has not confirmed the prorated charge yet. Check payment status again before retrying checkout.", 409);
    if (metadata.prorationPaymentCaptured !== true) {
      await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        metadata: { ...metadata, prorationPaymentCaptured: true, replacementAuthorizationRequired: true },
      } });
    }
    const subscriptionPaymentId = operation.paymentId ?? replacement.payment_id ?? upfront.id;
    if (!subscriptionPaymentId || !["authenticated", "active"].includes(String(replacement.status))) {
      throw new AppError("Razorpay has not confirmed the subscription authorization yet.", 409);
    }
    return finalizeImmediatePlanUpgrade({
      organizationId: input.organizationId, operationId: operation.id, paymentId: upfront.id,
      subscriptionId: operation.razorpaySubscriptionId, subscriptionPaymentId,
    });
  }
  if (metadata.singlePaymentUpgrade === true && operation.razorpayOrderId) {
    if (metadata.abortRequested === true) return abortImmediatePlanUpgrade(input);
    const payments = await fetchRazorpayOrderPayments(operation.razorpayOrderId);
    const expected = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
    if (metadata.planUpdateFailed === true) {
      const refunded = (Array.isArray(payments?.items) ? payments.items : []).find((payment: any) =>
        ["refunded", "partially_refunded"].includes(String(payment.status)) && Number(payment.amount_refunded ?? 0) >= expected);
      if (!refunded) throw new AppError("Razorpay has not confirmed the upgrade refund yet. Refresh Billing before retrying.", 409);
      await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "failed" } });
      return { status: "failed", refunded: true, amount: Number(operation.amount), currency: operation.currency };
    }
    const captured = (Array.isArray(payments?.items) ? payments.items : []).find((payment: any) =>
      payment.status === "captured" && String(payment.currency).toUpperCase() === operation.currency.toUpperCase() && Number(payment.amount) === expected);
    if (!captured) throw new AppError("Razorpay has not confirmed the single prorated payment yet. Finish or retry the same checkout from Billing.", 409);
    if (metadata.prorationPaymentCaptured !== true) {
      await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        metadata: { ...metadata, prorationPaymentCaptured: true },
      } });
    }
    if (!operation.razorpaySubscriptionId) {
      const prepared = await ensureTrialUpgradeReplacementAuthorization(operation);
      return { status: "authorization_required", replacementAuthorizationRequired: true, paymentCaptured: true, subscriptionId: prepared.subscriptionId };
    }
    const replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId);
    const subscriptionPaymentId = operation.paymentId ?? replacement.payment_id;
    if (!subscriptionPaymentId || !["authenticated", "active"].includes(String(replacement.status))) {
      return { status: "authorization_required", replacementAuthorizationRequired: true, paymentCaptured: true, subscriptionId: operation.razorpaySubscriptionId };
    }
    return finalizeImmediatePlanUpgrade({
      organizationId: input.organizationId, operationId: operation.id, orderId: operation.razorpayOrderId,
      paymentId: captured.id, subscriptionId: operation.razorpaySubscriptionId, subscriptionPaymentId,
    });
  }
  if (metadata.inPlace === true && operation.sourceSubscriptionId && operation.targetPlanId && operation.razorpayPlanId) {
    if (operation.status === "pending") throw new AppError("This plan change is awaiting confirmation.", 409);
    const [source, remote] = await Promise.all([
      prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId } }),
      fetchRazorpaySubscription(operation.sourceSubscriptionId),
    ]);
    if (!source || source.organizationId !== input.organizationId || remote.plan_id !== operation.razorpayPlanId) {
      throw new AppError("Razorpay has not confirmed the in-place plan update yet. Refresh Billing before retrying.", 409);
    }
    const targetPrice = Number(metadata.targetPrice);
    const targetTaxableAmount = Number(metadata.targetTaxableAmount);
    const targetTaxRateBps = Number(metadata.targetTaxRateBps);
    const targetTaxAmount = Number(metadata.targetTaxAmount);
    const targetGrossAmount = Number(metadata.targetGrossAmount);
    if (![targetPrice, targetTaxableAmount, targetTaxRateBps, targetTaxAmount, targetGrossAmount].every(Number.isFinite)) {
      throw new AppError("The target recurring price snapshot is unavailable. Contact SupportMi before retrying.", 409);
    }
    const quotaFailure = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${input.organizationId} FOR UPDATE`;
      try {
        const plan = await tx.plan.findUniqueOrThrow({ where: { id: operation.targetPlanId! } });
        await assertPlanQuota(input.organizationId, plan, tx);
      } catch (error) {
        if (!(error instanceof PlanQuotaError)) throw error;
        await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
          status: "reconciliation_required", metadata: { ...metadata, reason: "quota_exceeded_after_payment", violations: error.violations },
        } });
        return error;
      }
      await tx.organizationSubscription.update({ where: { id: source.id }, data: {
        planId: operation.targetPlanId!, razorpayPlanId: operation.razorpayPlanId!,
        price: targetPrice, taxableAmount: targetTaxableAmount, taxRateBps: targetTaxRateBps,
        taxAmount: targetTaxAmount, grossAmount: targetGrossAmount,
        taxJurisdiction: operation.taxJurisdiction, status: String(remote.status ?? source.status),
        currentStart: fromEpoch(remote.current_start) ?? source.currentStart,
        currentEnd: fromEpoch(remote.current_end) ?? source.currentEnd,
      } });
      await tx.organization.update({ where: { id: input.organizationId }, data: { planId: operation.targetPlanId!, isNew: false } });
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "completed" } });
      const offerId = typeof metadata.offerId === "string" ? metadata.offerId : null;
      if (offerId) await tx.organizationPlanOffer.update({ where: { id: offerId }, data: { status: "completed" } });
    });
    if (quotaFailure) throw quotaFailure;
    return { status: "completed", planName: operation.targetPlanId };
  }
  if (!operation.razorpayOrderId || !operation.razorpaySubscriptionId) throw new AppError("Immediate upgrade operation is missing provider references and needs SupportMi reconciliation.", 409);
  const [order, orderPayments, replacement] = await Promise.all([
    fetchRazorpayOrder(operation.razorpayOrderId),
    razorpayRequest<any>(`/orders/${encodeURIComponent(operation.razorpayOrderId)}/payments`),
    fetchRazorpaySubscription(operation.razorpaySubscriptionId),
  ]);
  const expected = amountToRazorpaySubunits(Number(operation.amount), operation.currency);
  const captured = (Array.isArray(orderPayments?.items) ? orderPayments.items : []).find((payment: any) => payment.status === "captured" && payment.currency === operation.currency && Number(payment.amount) === expected);
  const subscriptionPaymentId = operation.paymentId ?? replacement.payment_id;
  if (!captured || !subscriptionPaymentId || order.receipt !== operation.id || !["authenticated", "active"].includes(String(replacement.status))) {
    throw new AppError("Razorpay has not confirmed both the prorated payment and replacement subscription authorization yet.", 409);
  }
  return finalizeImmediatePlanUpgrade({
    organizationId: input.organizationId, operationId: operation.id, orderId: operation.razorpayOrderId,
    paymentId: captured.id, subscriptionId: operation.razorpaySubscriptionId, subscriptionPaymentId,
  });
}

export async function cancelScheduledOrganizationPlanChange(organizationId: string) {
  const operation = await prisma.organizationBillingOperation.findFirst({ where: { organizationId, operation: "scheduled_plan_change", status: { in: ["pending", "authorized"] } }, orderBy: { createdAt: "desc" } });
  if (!operation) throw new AppError("There is no scheduled plan change to cancel.", 404);
  if ((operation.metadata as Record<string, unknown> | null)?.inPlaceScheduled === true) {
    if (!operation.sourceSubscriptionId || !operation.startAt || operation.startAt <= new Date()) {
      throw new AppError("This change may already be effective. Refresh Billing before cancelling.", 409);
    }
    const source = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
    if (!source.has_scheduled_changes) throw new AppError("Razorpay has no pending update to cancel. Refresh Billing.", 409);
    const result = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/cancel_scheduled_changes`, "POST", {});
    if (result?.has_scheduled_changes !== false) throw new AppError("Razorpay has not confirmed cancellation of the scheduled change.", 502);
    await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "cancelled", lastWebhookAt: new Date() } });
    const offerId = (operation.metadata as Record<string, unknown> | null)?.offerId;
    if (typeof offerId === "string") {
      await prisma.organizationPlanOffer.updateMany({ where: { id: offerId, organizationId, status: "accepted" }, data: { status: "offered" } });
    }
    return { cancelled: true, sourceNeedsAuthorization: false };
  }
  const sourceSubscription = operation.sourceSubscriptionId
    ? await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId }, select: { status: true, trialEndsAt: true } })
    : null;
  if (sourceSubscription?.status === "cancelled" && sourceSubscription.trialEndsAt && sourceSubscription.trialEndsAt > new Date() &&
      operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "cancelled", lastWebhookAt: new Date() } });
    return { cancelled: true, sourceNeedsAuthorization: true };
  }
  if (operation.razorpaySubscriptionId) {
    let replacement;
    try { replacement = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(operation.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false }); }
    catch (error) {
      replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
      if (!replacement || !["cancelled", "completed", "expired"].includes(String(replacement.status))) throw error;
    }
    if (!["cancelled", "completed", "expired"].includes(String(replacement?.status))) {
      replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
      if (!replacement || !["cancelled", "completed", "expired"].includes(String(replacement.status))) throw new AppError("Razorpay has not confirmed cancellation of the replacement subscription.", 502);
    }
  }
  let sourceNeedsAuthorization = false;
  if (operation.sourceSubscriptionId) {
    let source = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
    if (["cancelled", "expired", "completed"].includes(String(source.status))) {
      sourceNeedsAuthorization = true;
    } else if (source.cancel_at_cycle_end) {
      try { await razorpayRequest(`/subscriptions/${encodeURIComponent(operation.sourceSubscriptionId)}/resume`, "POST", { resume_at: "now" }); }
      catch (error) {
        source = await fetchRazorpaySubscription(operation.sourceSubscriptionId).catch(() => null);
        if (!source || source.cancel_at_cycle_end) throw error;
      }
      source = await fetchRazorpaySubscription(operation.sourceSubscriptionId);
      if (["cancelled", "expired", "completed"].includes(String(source.status))) sourceNeedsAuthorization = true;
      else if (source.cancel_at_cycle_end) throw new AppError("Razorpay has not confirmed that the current subscription will continue.", 502);
    }
    await prisma.organizationSubscription.updateMany({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId }, data: {
      cancelAtCycleEnd: false,
      ...(sourceNeedsAuthorization ? { status: String(source.status), ...(fromEpoch(source.current_end) ? { currentEnd: fromEpoch(source.current_end) } : {}) } : {}),
    } });
  }
  await prisma.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "cancelled" } });
  const offerId = typeof (operation.metadata as Record<string, unknown> | null)?.offerId === "string" ? String((operation.metadata as Record<string, unknown>).offerId) : null;
  if (offerId) {
    const offer = await prisma.organizationPlanOffer.findFirst({ where: { id: offerId, organizationId } });
    if (offer?.status === "accepted") await prisma.organizationPlanOffer.update({ where: { id: offerId }, data: { status: offer.expiresAt > new Date() ? "offered" : "expired" } });
  }
  return { cancelled: true, sourceNeedsAuthorization };
}

export async function cancelOrganizationRenewal(organizationId: string) {
  const operation = await prisma.organizationBillingOperation.findFirst({
    where: { organizationId, operation: "renewal", status: { in: ["pending", "authorized"] } },
    orderBy: { createdAt: "desc" },
  });
  if (!operation?.razorpaySubscriptionId) throw new AppError("There is no authorized renewal to cancel.", 404);
  if (!operation.startAt || operation.startAt <= new Date()) {
    throw new AppError("This renewal has already started and can no longer be cancelled from Billing.", 409);
  }

  let replacement;
  try {
    replacement = await razorpayRequest<any>(`/subscriptions/${encodeURIComponent(operation.razorpaySubscriptionId)}/cancel`, "POST", { cancel_at_cycle_end: false });
  } catch (error) {
    replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
    if (!replacement || !["cancelled", "expired"].includes(String(replacement.status))) throw error;
  }
  if (!replacement || !["cancelled", "expired"].includes(String(replacement.status))) {
    replacement = await fetchRazorpaySubscription(operation.razorpaySubscriptionId).catch(() => null);
    if (!replacement || !["cancelled", "expired"].includes(String(replacement.status))) {
      throw new AppError("Razorpay has not confirmed cancellation of the scheduled renewal yet.", 502);
    }
  }

  await prisma.organizationBillingOperation.update({
    where: { id: operation.id },
    data: { status: "cancelled", lastWebhookAt: new Date() },
  });
  return { cancelled: true, accessUntil: operation.startAt };
}

export async function verifyBillingOperation(input: { organizationId: string; operationId: string; paymentId: string; subscriptionId: string; signature: string }) {
  if (!verifySubscriptionSignature(input.paymentId, input.subscriptionId, input.signature)) throw new AppError("Razorpay could not verify this subscription authorization.", 400);
  const operation = await prisma.organizationBillingOperation.findUnique({ where: { id: input.operationId }, include: { targetPlan: true } });
  if (!operation || operation.organizationId !== input.organizationId || operation.razorpaySubscriptionId !== input.subscriptionId) throw new AppError("Billing operation was not found.", 404);
  if (operation.status === "authorized") {
    if (operation.operation === "scheduled_plan_change" && operation.sourceSubscriptionId && operation.startAt && operation.startAt > new Date()) {
      const source = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId } });
      const sourceHasNotStarted = Boolean(source?.status === "authenticated" && (!source.currentStart || source.currentStart > new Date()));
      if (source && !sourceHasNotStarted && !["cancelled", "expired"].includes(source.status)) {
        await endSourceForScheduledChange(operation.id, source.razorpaySubscriptionId);
      }
    }
    return { status: operation.status, startAt: operation.startAt };
  }
  if (operation.expiresAt && operation.expiresAt < new Date()) throw new AppError("This checkout expired. Start again from Billing.", 410);
  const remote = await fetchRazorpaySubscription(input.subscriptionId);
  if (remote.notes?.supportmi_operation_id !== operation.id || remote.plan_id !== operation.razorpayPlanId) throw new AppError("Razorpay subscription does not match this billing operation.", 400);
  if (!["authenticated", "active"].includes(String(remote.status))) throw new AppError("Razorpay has not authorized this subscription yet.", 409);
  if (!operation.startAt || operation.startAt <= new Date()) {
    const payment = await getRazorpayPayment(input.paymentId);
    if ((payment.subscription_id && payment.subscription_id !== remote.id) ||
        !matchesCapturedPayment(payment, Number(operation.grossAmount), operation.currency)) {
      throw new AppError("The recurring payment has not been captured yet. Refresh Billing after Razorpay confirms it.", 409);
    }
  }
  const offer = await validateOfferForOperation(operation);
  if (operation.operation === "scheduled_plan_change" && operation.sourceSubscriptionId && operation.startAt && operation.startAt > new Date()) {
    const source = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: operation.sourceSubscriptionId } });
    const sourceHasNotStarted = Boolean(source?.status === "authenticated" && (!source.currentStart || source.currentStart > new Date()));
    if (source && !sourceHasNotStarted && !["cancelled", "expired"].includes(source.status)) {
      await endSourceForScheduledChange(operation.id, source.razorpaySubscriptionId);
    }
  }
  if (operation.operation === "scheduled_plan_change") await cancelPriorRenewalAfterPlanAuthorization(input.organizationId, operation.id);
  await prisma.$transaction(async (tx) => {
    await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "authorized", paymentId: input.paymentId, ...(offer ? { metadata: { ...(operation.metadata as object), offerAuthorizedAt: new Date().toISOString() } } : {}) } });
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
      await tx.organization.update({ where: { id: operation.organizationId }, data: { planId: operation.targetPlanId, isNew: false } });
      if (offer) await tx.organizationPlanOffer.update({ where: { id: offer.id }, data: { status: "completed" } });
    }
  });
  return { status: "authorized", startAt: operation.startAt, planName: operation.targetPlan?.name };
}

export async function handleRazorpayWebhook(rawBody: Buffer | undefined, signature: string | undefined, _eventHeader: string | undefined) {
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
  const eventId = crypto.createHash("sha256").update(rawBody).digest("hex");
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
  if (!statusByEvent[event]) return { received: true, ignored: true };
  const status = statusByEvent[event];
  const eventAt = fromEpoch(payload?.created_at) ?? new Date();

  if (["subscription.authenticated", "subscription.activated", "subscription.charged"].includes(event)) {
    await finalizePublicSignupFromWebhook(subscription);
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${eventId}, 0))`;
    const alreadyProcessed = await tx.razorpayWebhookEvent.findUnique({ where: { id: eventId } });
    if (alreadyProcessed) return;
    await tx.razorpayWebhookEvent.create({ data: { id: eventId, event } });
    let operationRow = await tx.organizationBillingOperation.findUnique({ where: { razorpaySubscriptionId: subscription.id }, include: { targetPlan: true } });
    if (operationRow && operationRow.status !== "completed") {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${operationRow.organizationId} FOR UPDATE`;
      operationRow = await tx.organizationBillingOperation.findUnique({ where: { razorpaySubscriptionId: subscription.id }, include: { targetPlan: true } });
    }
    const operation = operationRow?.status === "completed" ? null : operationRow;
    if (operation) {
      if (["cancelled", "reconciliation_required"].includes(operation.status) || (operation.metadata as Record<string, unknown> | null)?.abortRequested) return;
      if (operation.lastWebhookAt && operation.lastWebhookAt > eventAt) return;
      const isImmediateUpgrade = operation.operation === "upgrade_now";
      if (subscription.plan_id !== operation.razorpayPlanId || (!isImmediateUpgrade && (subscription.notes?.supportmi_operation_id !== operation.id || subscription.notes?.supportmi_organization_id !== operation.organizationId))) return;
      if (isImmediateUpgrade) {
        const authorizedEvent = ["subscription.authenticated", "subscription.activated", "subscription.resumed"].includes(event);
        if (authorizedEvent) await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "authorized", lastWebhookAt: eventAt, paymentId: subscription.payment_id ?? undefined, metadata: { ...(operation.metadata as object), providerAuthorizedAt: eventAt.toISOString() } } });
        return;
      }
      const activated = ["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.resumed"].includes(event);
      await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
        status: isImmediateUpgrade && event === "subscription.charged" ? "completed" : status === "cancelled" || status === "expired" || status === "completed" ? status : activated ? "authorized" : status,
        lastWebhookAt: eventAt, paymentId: subscription.payment_id ?? undefined,
        ...(activated && operation.operation === "scheduled_plan_change" && typeof (operation.metadata as Record<string, unknown>)?.offerId === "string" ? { metadata: { ...(operation.metadata as object), offerAuthorizedAt: eventAt.toISOString() } } : {}),
      } });
      let verifiedOffer = null;
      if (activated && operation.operation === "scheduled_plan_change") {
        try { verifiedOffer = await validateOfferForOperation(operation, tx); }
        catch {
          await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "reconciliation_required" } });
          return;
        }
      }
      if (activated && operation.targetPlanId) {
        const effective = !operation.startAt || operation.startAt <= new Date();
        if (!effective || !matchesCapturedPayment(payload?.payload?.payment?.entity, Number(operation.grossAmount), operation.currency)) {
          await queueSubscriptionNotice(tx, operation.organizationId, subscription.id, event, status, payload?.payload?.payment?.entity?.id);
          return;
        }
        try {
          const plan = await tx.plan.findUniqueOrThrow({ where: { id: operation.targetPlanId } });
          await assertPlanQuota(operation.organizationId, plan, tx);
        } catch (error) {
          if (!(error instanceof PlanQuotaError)) throw error;
          await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: {
            status: "reconciliation_required", paymentId: payload?.payload?.payment?.entity?.id,
            metadata: { ...(operation.metadata as object), reason: "quota_exceeded_after_payment", violations: error.violations },
          } });
          return;
        }
        const sub = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
        const upgradeMeta = (operation.metadata ?? {}) as Record<string, unknown>;
        const recurringPrice = isImmediateUpgrade ? Number(upgradeMeta.targetPrice) : Number(operation.taxableAmount);
        const recurringTaxableAmount = isImmediateUpgrade ? Number(upgradeMeta.targetTaxableAmount) : Number(operation.taxableAmount);
        const recurringTaxRateBps = isImmediateUpgrade ? Number(upgradeMeta.targetTaxRateBps) : operation.taxRateBps;
        const recurringTaxAmount = isImmediateUpgrade ? Number(upgradeMeta.targetTaxAmount) : Number(operation.taxAmount);
        const recurringGrossAmount = isImmediateUpgrade ? Number(upgradeMeta.targetGrossAmount) : Number(operation.grossAmount);
        if (![recurringPrice, recurringTaxableAmount, recurringTaxRateBps, recurringTaxAmount, recurringGrossAmount].every(Number.isFinite)) {
          await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "reconciliation_required" } });
          return;
        }
        const data = {
          organizationId: operation.organizationId, planId: operation.targetPlanId, razorpaySubscriptionId: subscription.id,
          razorpayPlanId: operation.razorpayPlanId ?? "", currency: operation.currency, billingInterval: operation.billingInterval,
          price: recurringPrice, taxableAmount: recurringTaxableAmount, taxRateBps: recurringTaxRateBps,
          taxAmount: recurringTaxAmount, grossAmount: recurringGrossAmount, taxJurisdiction: operation.taxJurisdiction,
          status, currentStart: fromEpoch(subscription.current_start) ?? operation.startAt,
          currentEnd: fromEpoch(subscription.current_end), lastPaymentId: subscription.payment_id ?? null,
          cancelAtCycleEnd: Boolean(subscription.cancel_at_cycle_end), lastWebhookAt: eventAt,
        };
        if (!sub) await tx.organizationSubscription.create({ data });
        else await tx.organizationSubscription.update({ where: { id: sub.id }, data: { planId: operation.targetPlanId, razorpayPlanId: operation.razorpayPlanId ?? sub.razorpayPlanId, price: recurringPrice, taxableAmount: recurringTaxableAmount, taxRateBps: recurringTaxRateBps, taxAmount: recurringTaxAmount, grossAmount: recurringGrossAmount, taxJurisdiction: operation.taxJurisdiction, status, currentStart: data.currentStart, currentEnd: data.currentEnd, lastPaymentId: data.lastPaymentId, cancelAtCycleEnd: data.cancelAtCycleEnd, lastWebhookAt: eventAt } });
        if (event === "subscription.charged") {
          const chargedRow = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
          if (chargedRow) await persistChargedTaxSnapshot(tx, chargedRow, payload, eventId, eventAt, isImmediateUpgrade ? {
            currency: operation.currency, taxJurisdiction: operation.taxJurisdiction, taxRateBps: operation.taxRateBps,
            taxableAmount: operation.taxableAmount, taxAmount: operation.taxAmount, grossAmount: operation.grossAmount,
          } : undefined);
        }
        await tx.organization.update({ where: { id: operation.organizationId }, data: { planId: operation.targetPlanId, isNew: false } });
        await tx.organizationBillingOperation.update({ where: { id: operation.id }, data: { status: "completed" } });
        if (verifiedOffer) await tx.organizationPlanOffer.update({ where: { id: verifiedOffer.id }, data: { status: "completed" } });
      }
      await queueSubscriptionNotice(tx, operation.organizationId, subscription.id, event, status, payload?.payload?.payment?.entity?.id);
      return;
    }
    const inPlace = await tx.organizationBillingOperation.findFirst({ where: {
      sourceSubscriptionId: subscription.id, operation: "scheduled_plan_change",
      status: { in: ["authorized", "completed"] }, metadata: { path: ["inPlaceScheduled"], equals: true },
    }, orderBy: { createdAt: "desc" } });
    let local = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
    if (local) {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${local.organizationId} FOR UPDATE`;
      local = await tx.organizationSubscription.findUnique({ where: { id: local.id } });
    }
    if (!local || local.paymentMethod === "platform_override_retired") return;
    const current = await tx.organizationSubscription.findFirst({
      where: { organizationId: local.organizationId, status: { notIn: ["created", "failed"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    // Older mandates can deliver delayed events after an upgrade or renewal.
    // Preserve a verified historical charge without changing current access.
    if (local.status !== "created" && current && current.id !== local.id) {
      if (event === "subscription.charged" && subscription.plan_id === local.razorpayPlanId &&
          subscription.notes?.supportmi_organization_id === local.organizationId && subscription.notes?.supportmi_plan_id === local.planId) {
        await persistChargedTaxSnapshot(tx, local, payload, eventId, eventAt);
      }
      return;
    }
    if (local.status === "created" && checkoutConflictsWithAssignment(current, local)) return;
    if (["cancelled", "completed", "expired", "failed"].includes(local.status) &&
        ["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.resumed"].includes(event)) return;
    if (inPlace?.status === "authorized" && inPlace.organizationId === local.organizationId &&
        event === "subscription.charged" && inPlace.startAt && eventAt.getTime() >= Math.floor(inPlace.startAt.getTime() / 1000) * 1000 &&
        subscription.plan_id === inPlace.razorpayPlanId &&
        subscription.notes?.supportmi_organization_id === local.organizationId &&
        matchesCapturedPayment(payload?.payload?.payment?.entity, Number(inPlace.grossAmount), inPlace.currency)) {
      try {
        const plan = await tx.plan.findUniqueOrThrow({ where: { id: inPlace.targetPlanId! } });
        await assertPlanQuota(local.organizationId, plan, tx);
      } catch (error) {
        if (!(error instanceof PlanQuotaError)) throw error;
        await tx.organizationBillingOperation.update({ where: { id: inPlace.id }, data: {
          status: "reconciliation_required", paymentId: payload?.payload?.payment?.entity?.id,
          metadata: { ...(inPlace.metadata as object), reason: "quota_exceeded_after_payment", violations: error.violations },
        } });
        return;
      }
      const offer = await validateOfferForOperation(inPlace, tx);
      const updated = await tx.organizationSubscription.update({ where: { id: local.id }, data: {
        planId: inPlace.targetPlanId!, razorpayPlanId: inPlace.razorpayPlanId!,
        currency: inPlace.currency, billingInterval: inPlace.billingInterval,
        price: inPlace.taxableAmount, taxableAmount: inPlace.taxableAmount, taxRateBps: inPlace.taxRateBps,
        taxAmount: inPlace.taxAmount, grossAmount: inPlace.grossAmount, taxJurisdiction: inPlace.taxJurisdiction,
        status: "active", currentStart: fromEpoch(subscription.current_start) ?? inPlace.startAt,
        currentEnd: fromEpoch(subscription.current_end), lastPaymentId: payload.payload.payment.entity.id,
        cancelAtCycleEnd: Boolean(subscription.cancel_at_cycle_end), lastWebhookAt: eventAt,
      } });
      await persistChargedTaxSnapshot(tx, updated, payload, eventId, eventAt);
      await tx.organization.update({ where: { id: local.organizationId }, data: { planId: inPlace.targetPlanId!, isNew: false } });
      await tx.organizationBillingOperation.update({ where: { id: inPlace.id }, data: { status: "completed", lastWebhookAt: eventAt } });
      if (offer) await tx.organizationPlanOffer.update({ where: { id: offer.id }, data: { status: "completed" } });
      await queueSubscriptionNotice(tx, local.organizationId, subscription.id, event, status, payload?.payload?.payment?.entity?.id);
      return;
    }
    if (subscription.plan_id !== local.razorpayPlanId ||
        subscription.notes?.supportmi_organization_id !== local.organizationId ||
        (subscription.notes?.supportmi_plan_id !== local.planId &&
          !(inPlace?.status === "completed" && inPlace.targetPlanId === local.planId))) return;
    if (isStaleSubscriptionEvent(local.lastWebhookAt, local.status, eventAt, status)) return;
    const activation = ["subscription.authenticated", "subscription.activated", "subscription.charged", "subscription.resumed"].includes(event);
    const initial = ["created", "authenticated"].includes(local.status) && !local.trialEndsAt && !local.currentEnd;
    if (initial && activation && !matchesCapturedPayment(payload?.payload?.payment?.entity, Number(local.grossAmount), local.currency)) return;
    if (local.status === "created" && activation) {
      try {
        const plan = await tx.plan.findUniqueOrThrow({ where: { id: local.planId } });
        await assertPlanQuota(local.organizationId, plan, tx);
      } catch (error) {
        if (!(error instanceof PlanQuotaError)) throw error;
        await recordCheckoutQuotaReconciliation(tx, local, error, payload?.payload?.payment?.entity?.id);
        return;
      }
    }
    await tx.organizationSubscription.update({
      where: { id: local.id },
      data: {
        status: status === "authenticated" && local.trialEndsAt && local.trialEndsAt > new Date() ? "trialing" : status,
        currentStart: fromEpoch(subscription.current_start) ?? local.currentStart,
        currentEnd: fromEpoch(subscription.current_end) ?? local.currentEnd,
        cancelAtCycleEnd: Boolean(subscription.cancel_at_cycle_end),
        lastPaymentId: payload?.payload?.payment?.entity?.id ?? subscription.payment_id ?? local.lastPaymentId,
        paymentMethod: subscription.payment_method ?? local.paymentMethod,
        lastWebhookAt: eventAt,
      },
    });
    if (event === "subscription.charged") {
      const chargedRow = await tx.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
      if (chargedRow) await persistChargedTaxSnapshot(tx, chargedRow, payload, eventId, eventAt);
    }
    if (activation && (!initial || matchesCapturedPayment(payload?.payload?.payment?.entity, Number(local.grossAmount), local.currency))) {
      await tx.organization.update({ where: { id: local.organizationId }, data: { planId: local.planId, isNew: false } });
    }
    await queueSubscriptionNotice(tx, local.organizationId, subscription.id, event, status, payload?.payload?.payment?.entity?.id);
  });
  const scheduledOperation = await prisma.organizationBillingOperation.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
  if (scheduledOperation?.operation === "scheduled_plan_change" && scheduledOperation.status === "authorized" && scheduledOperation.sourceSubscriptionId && scheduledOperation.startAt && scheduledOperation.startAt > new Date()) {
    const source = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: scheduledOperation.sourceSubscriptionId } });
    const sourceHasNotStarted = Boolean(source?.status === "authenticated" && (!source.currentStart || source.currentStart > new Date()));
    if (source && !sourceHasNotStarted && !source.cancelAtCycleEnd && source.status !== "cancelled" && source.status !== "expired") {
      await endSourceForScheduledChange(scheduledOperation.id, source.razorpaySubscriptionId);
    }
  }
  if (["subscription.activated", "subscription.charged"].includes(event)) {
    const scheduledChange = await prisma.organizationBillingOperation.findFirst({ where: {
      sourceSubscriptionId: subscription.id, operation: "scheduled_plan_change", status: "authorized", startAt: { gt: new Date() },
    }, orderBy: { createdAt: "desc" } });
    if (scheduledChange) {
      const source = await prisma.organizationSubscription.findUnique({ where: { razorpaySubscriptionId: subscription.id } });
      if (source && !source.cancelAtCycleEnd && source.status !== "cancelled" && source.status !== "expired") {
        await endSourceForScheduledChange(scheduledChange.id, subscription.id);
      }
    }
  }
  return { received: true };
}
