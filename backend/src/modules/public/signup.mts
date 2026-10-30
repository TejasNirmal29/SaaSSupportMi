import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { seedOrgCategories } from "@/lib/orgCategorySeed.mts";
import { seedOrgRoles, seedOrgStructure } from "@/lib/orgRoleSeed.mts";
import {
  createRazorpaySubscriptionForSignup,
  ensureTaxedRazorpayPlanPrice,
  fetchRazorpaySubscription,
  getRazorpayKeyId,
  verifySubscriptionSignature,
} from "@/modules/orgPlan/billing.mts";

const SIGNUP_TTL_MS = 30 * 60 * 1000;

function fromEpoch(value: unknown): Date | null {
  const epoch = Number(value);
  return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : null;
}

export async function listPublicPlans() {
  return prisma.plan.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: {
      id: true, code: true, name: true, description: true, monthlyPriceInr: true, trialDays: true,
      maxAgents: true, maxOrgAdmins: true, maxTicketsMonth: true, maxContacts: true,
      storageMb: true, featureTicketing: true, featureAssignAgents: true,
      featureEmailNotifications: true, featureAuditLogs: true, featureRbac: true,
      featureReports: true, featureSla: true, featureMfa: true, featureMultiBranch: true,
      featureLiveChat: true,
      prices: { select: { id: true, billingInterval: true, currency: true, amount: true } },
    },
  });
}

export async function startPublicSignup(input: {
  organizationName: string; organizationSlug: string; adminName: string; adminEmail: string;
  adminPhone: string; password: string; planCode: string; currency: string; billingInterval: string;
  billingCountry: string; billingState?: string; gstin?: string;
}) {
  const email = input.adminEmail.trim().toLowerCase();
  const phone = input.adminPhone.trim();
  const slug = input.organizationSlug.trim().toLowerCase();
  await prisma.pendingOrganizationSignup.updateMany({
    where: { status: "pending", expiresAt: { lt: new Date() } },
    data: { status: "expired", passwordHash: null },
  });
  const currency = input.currency.toUpperCase();
  const billingInterval = input.billingInterval;
  const [plan, existingUser, existingOrg, pending, priorTrial] = await Promise.all([
    prisma.plan.findFirst({ where: { code: { equals: input.planCode.toUpperCase(), not: "ENTERPRISE" }, isActive: true, monthlyPriceInr: { gt: 0 }, prices: { some: { currency, billingInterval } } }, include: { prices: { where: { currency, billingInterval }, take: 1 } } }),
    prisma.user.findFirst({ where: { email }, select: { id: true } }),
    prisma.organization.findUnique({ where: { slug }, select: { id: true } }),
    prisma.pendingOrganizationSignup.findFirst({
      where: { status: "pending", expiresAt: { gt: new Date() }, OR: [{ adminEmail: email }, { adminPhone: phone }, { organizationSlug: slug }] },
      select: { id: true },
    }),
    prisma.pendingOrganizationSignup.findFirst({
      where: { status: "completed", trialEndsAt: { not: null }, OR: [{ adminEmail: email }, { adminPhone: phone }] },
      select: { id: true },
    }),
  ]);
  if (!plan) throw new AppError("The selected plan is unavailable.", 404);
  const price = plan.prices[0];
  if (!price) throw new AppError(`A ${currency} ${billingInterval} price is not configured for this plan yet.`, 409);
  if (existingUser) throw new AppError("An account already uses this email. Sign in or contact your organization administrator.", 409);
  if (existingOrg) throw new AppError("That workspace address is already in use.", 409);
  if (pending) throw new AppError("A signup checkout is already in progress for this email or phone.", 409);

  const trialDays = priorTrial ? 0 : plan.trialDays;
  const passwordHash = await BcryptService.hashPassword(input.password);
  const tax = await ensureTaxedRazorpayPlanPrice(plan, price, input.billingCountry);
  const razorpayPlanId = tax.razorpayPlanId;
  const signup = await prisma.pendingOrganizationSignup.create({
    data: {
      organizationName: input.organizationName.trim(),
      organizationSlug: slug,
      adminName: input.adminName.trim(),
      adminEmail: email,
      adminPhone: phone,
      passwordHash,
      planId: plan.id,
      razorpayPlanId,
      currency,
      billingInterval,
      price: price.amount,
      billingCountry: tax.taxJurisdiction,
      billingState: input.billingState?.trim() || null,
      gstin: input.gstin?.trim() || null,
      taxableAmount: tax.taxableAmount,
      taxRateBps: tax.taxRateBps,
      taxAmount: tax.taxAmount,
      grossAmount: tax.grossAmount,
      taxJurisdiction: tax.taxJurisdiction,
      expiresAt: new Date(Date.now() + SIGNUP_TTL_MS),
      trialEndsAt: trialDays ? new Date(Date.now() + trialDays * 86_400_000) : null,
    },
  });

  try {
    const remote = await createRazorpaySubscriptionForSignup({
      planId: razorpayPlanId,
      subscriptionId: signup.id,
      trialDays,
      billingInterval,
    });
    if (typeof remote?.id !== "string" || !remote.id.startsWith("sub_")) {
      throw new AppError("Razorpay returned an invalid subscription reference.", 502);
    }
    await prisma.pendingOrganizationSignup.update({
      where: { id: signup.id },
      data: { razorpaySubscriptionId: remote.id },
    });
    return {
      signupId: signup.id,
      subscriptionId: remote.id,
      keyId: getRazorpayKeyId(),
      plan: { code: plan.code, name: plan.name, price: Number(price.amount), ...tax, currency, billingInterval },
      trialDays,
      prefill: { name: input.adminName.trim(), email, contact: phone },
    };
  } catch (error) {
    await prisma.pendingOrganizationSignup.update({
      where: { id: signup.id }, data: { status: "failed", passwordHash: null },
    });
    throw error;
  }
}

async function finalizeSignup(pendingId: string, remote: any, paymentId: string | null) {
  const pending = await prisma.pendingOrganizationSignup.findUnique({
    where: { id: pendingId }, include: { plan: true },
  });
  if (!pending) throw new AppError("Signup checkout was not found.", 404);
  if (pending.status === "completed" && pending.organizationId) {
    const organization = await prisma.organization.findUnique({ where: { id: pending.organizationId }, select: { name: true, slug: true } });
    return { completed: true, organization, adminEmail: pending.adminEmail };
  }
  if (pending.status !== "pending" || !pending.passwordHash || pending.expiresAt < new Date()) {
    throw new AppError("This signup checkout expired. Start again to create your workspace.", 410);
  }
  if (remote.id !== pending.razorpaySubscriptionId || remote.plan_id !== pending.razorpayPlanId ||
      remote.notes?.supportmi_signup_id !== pending.id || !["authenticated", "active"].includes(String(remote.status))) {
    throw new AppError("Razorpay has not authorized this signup subscription.", 409);
  }

  const now = new Date();
  const monthKey = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "pending_organization_signups" WHERE "id" = ${pending.id} FOR UPDATE`;
    const latest = await tx.pendingOrganizationSignup.findUnique({ where: { id: pending.id } });
    if (!latest) throw new AppError("Signup checkout was not found.", 404);
    if (latest.status === "completed" && latest.organizationId) {
      const organization = await tx.organization.findUnique({ where: { id: latest.organizationId }, select: { name: true, slug: true } });
      return { completed: true, organization, adminEmail: latest.adminEmail };
    }
    if (latest.expiresAt < new Date() || !latest.passwordHash) throw new AppError("This signup checkout expired. Start again.", 410);

    const [user, orgBySlug] = await Promise.all([
      tx.user.findFirst({ where: { email: latest.adminEmail }, select: { id: true } }),
      tx.organization.findUnique({ where: { slug: latest.organizationSlug }, select: { id: true } }),
    ]);
    if (user || orgBySlug) throw new AppError("The signup details are already in use. Contact SupportMi support.", 409);

    const organization = await tx.organization.create({
      data: { name: latest.organizationName, slug: latest.organizationSlug, status: "ACTIVE", planId: latest.planId, monthKey, ticketCountMonth: 0, billingCountry: latest.billingCountry, billingState: latest.billingState, gstin: latest.gstin },
    });
    await seedOrgCategories(tx, organization.id);
    const roleMap = await seedOrgRoles(tx, organization.id);
    await seedOrgStructure(tx, organization.id);
    await tx.user.create({
      data: {
        name: latest.adminName,
        email: latest.adminEmail,
        phone: latest.adminPhone,
        passwordHash: latest.passwordHash,
        role: "ORG_ADMIN",
        isSystemAdmin: true,
        isActive: true,
        organizationId: organization.id,
        orgRoleId: roleMap["org-owner"],
      },
    });
    await tx.organizationSubscription.create({
      data: {
        organizationId: organization.id,
        planId: latest.planId,
        razorpaySubscriptionId: remote.id,
        razorpayPlanId: latest.razorpayPlanId,
        currency: latest.currency,
        billingInterval: latest.billingInterval,
        price: latest.price,
        taxableAmount: latest.taxableAmount,
        taxRateBps: latest.taxRateBps,
        taxAmount: latest.taxAmount,
        grossAmount: latest.grossAmount,
        taxJurisdiction: latest.taxJurisdiction,
        status: latest.trialEndsAt && latest.trialEndsAt > now ? "trialing" : String(remote.status),
        trialEndsAt: latest.trialEndsAt,
        currentStart: fromEpoch(remote.current_start),
        currentEnd: fromEpoch(remote.current_end),
        lastPaymentId: paymentId,
      },
    });
    await tx.pendingOrganizationSignup.update({
      where: { id: latest.id },
      data: { status: "completed", organizationId: organization.id, passwordHash: null },
    });
    return { completed: true, organization: { name: organization.name, slug: organization.slug }, adminEmail: latest.adminEmail };
  });
}

export async function verifyPublicSignup(input: {
  signupId: string; paymentId: string; subscriptionId: string; signature: string;
}) {
  if (!verifySubscriptionSignature(input.paymentId, input.subscriptionId, input.signature)) {
    throw new AppError("Razorpay could not verify this signup payment.", 400);
  }
  const signup = await prisma.pendingOrganizationSignup.findUnique({ where: { id: input.signupId } });
  if (!signup || signup.razorpaySubscriptionId !== input.subscriptionId) throw new AppError("Signup checkout was not found.", 404);
  const remote = await fetchRazorpaySubscription(input.subscriptionId);
  return finalizeSignup(input.signupId, remote, input.paymentId);
}

export async function finalizePublicSignupFromWebhook(remote: any) {
  const signupId = String(remote?.notes?.supportmi_signup_id ?? "");
  if (!signupId) return null;
  const signup = await prisma.pendingOrganizationSignup.findUnique({ where: { id: signupId } });
  if (!signup || signup.razorpaySubscriptionId !== remote.id || remote.plan_id !== signup.razorpayPlanId) return null;
  return finalizeSignup(signupId, remote, remote.payment_id ?? null);
}

export async function submitEnterpriseQuote(input: {
  organizationName: string; contactName: string; contactEmail: string; phone: string;
  requestedUsers: number; requestedAdmins: number; expectedTicketsPerMonth: number;
  requestedStorageGb: number; billingInterval: string; currency: string; requirements?: string;
}) {
  const quote = await prisma.enterpriseQuoteRequest.create({
    data: { ...input, contactEmail: input.contactEmail.trim().toLowerCase(), currency: input.currency.toUpperCase(), requirements: input.requirements?.trim() || null },
    select: { id: true, organizationName: true },
  });
  return { requestId: quote.id, organizationName: quote.organizationName };
}
