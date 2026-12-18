import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { NotificationType, Role } from "@prisma/client.ts";
import { seedOrgCategories } from "@/lib/orgCategorySeed.mts";
import { seedOrgRoles, seedOrgStructure } from "@/lib/orgRoleSeed.mts";
import { calculateSubscriptionTax } from "@/modules/orgPlan/subscriptionTax.mts";
import {
  fetchRazorpaySubscription, getRazorpayPayment, matchesCapturedPayment,
  verifyRazorpayPlanPrice, verifySubscriptionSignature,
} from "@/modules/orgPlan/billing.mts";

const SIGNUP_TTL_MS = 30 * 60 * 1000;


export async function listPublicPlans() {
  return prisma.plan.findMany({
    where: { isActive: true, isPublic: true },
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
  adminPhone: string; password: string; planCode?: string; currency: string; billingInterval: string;
  billingCountry: string; billingState?: string; gstin?: string;
}) {
  const email = input.adminEmail.trim().toLowerCase();
  const phone = input.adminPhone.trim();
  const slug = input.organizationSlug.trim().toLowerCase();
  const currency = input.currency.toUpperCase();
  const billingInterval = input.billingInterval;
  const plan = await prisma.plan.findFirst({
    where: { code: { equals: "BASIC", not: "ENTERPRISE" }, isActive: true, isPublic: true, prices: { some: { currency, billingInterval } } },
    include: { prices: { where: { currency, billingInterval }, take: 1 } },
  });
  if (!plan) throw new AppError("The selected plan is unavailable.", 404);
  const price = plan.prices[0];
  if (!price) throw new AppError(`A ${currency} ${billingInterval} price is not configured for this plan yet.`, 409);
  const passwordHash = await BcryptService.hashPassword(input.password);
  const tax = calculateSubscriptionTax({ baseAmount: Number(price.amount), currency, country: input.billingCountry });

  const allocation = await prisma.$transaction(async (tx) => {
    const locks = [`signup-email:${email}`, `signup-phone:${phone}`, `signup-slug:${slug}`].sort();
    for (const lock of locks) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
    const [existingUser, existingOrg, pending, priorTrial] = await Promise.all([
      tx.user.findFirst({ where: { email }, select: { id: true } }),
      tx.organization.findUnique({ where: { slug }, select: { id: true } }),
      tx.pendingOrganizationSignup.findFirst({
        where: { OR: [{ adminEmail: email }, { adminPhone: phone }, { organizationSlug: slug }] },
        orderBy: { createdAt: "desc" },
      }),
      tx.pendingOrganizationSignup.findFirst({
        where: { trialEndsAt: { not: null }, OR: [{ adminEmail: email }, { adminPhone: phone }] },
        select: { id: true },
      }),
    ]);
    if (existingUser) throw new AppError("An account already uses this email. Sign in or contact your organization administrator.", 409);
    if (existingOrg) throw new AppError("That workspace address is already in use.", 409);
    if (pending && ["pending", "reconciliation_required", "expired", "failed"].includes(pending.status)) {
      return { kind: "existing" as const, pending };
    }

    // Only a brand-new Basic monthly signup receives the one-time free trial.
    // Every other plan and every repeat/paid signup starts as paid billing.
    if (billingInterval !== "monthly" || (input.planCode ?? "BASIC").toUpperCase() !== "BASIC" || priorTrial) {
      throw new AppError("This signup is not eligible for a new Basic trial. Sign in or contact SupportMi to arrange a subscription.", 409);
    }
    const trialDays = 30;
    const createdAt = new Date();
    const signup = await tx.pendingOrganizationSignup.create({
      data: {
        organizationName: input.organizationName.trim(), organizationSlug: slug,
        adminName: input.adminName.trim(), adminEmail: email, adminPhone: phone, passwordHash,
        planId: plan.id, 
        currency, 
        razorpayPlanId: "",
        billingInterval, price: price.amount,
        billingCountry: tax.taxJurisdiction, billingState: input.billingState?.trim() || null,
        gstin: input.gstin?.trim() || null, taxableAmount: tax.taxableAmount,
        taxRateBps: tax.taxRateBps, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount,
        taxJurisdiction: tax.taxJurisdiction, expiresAt: new Date(createdAt.getTime() + SIGNUP_TTL_MS),
        trialEndsAt: trialDays ? new Date(createdAt.getTime() + trialDays * 86_400_000) : null,
      },
    });
    return { kind: "created" as const, signup, trialDays };
  });

  if (allocation.kind === "existing") {
    const signup = allocation.pending;
    const sameIdentity =
      signup.adminEmail === email &&
      signup.adminPhone === phone &&
      signup.organizationSlug === slug;
    if (!sameIdentity) {
      throw new AppError(
        "A signup is already open for this email, phone, or workspace. Use the same details or contact SupportMi.",
        409,
      );
    }
    if (!signup.passwordHash || !(await BcryptService.comparePassword(input.password, signup.passwordHash))) {
      throw new AppError("This signup cannot be resumed with those credentials. Contact SupportMi for assistance.", 409);
    }
    return finalizeSignup(signup.id);
  }

  return finalizeSignup(allocation.signup.id);
}

async function finalizeSignup(pendingId: string, callback?: { subscriptionId: string; paymentId: string }) {
  const pending = await prisma.pendingOrganizationSignup.findUnique({
    where: { id: pendingId }, include: { plan: true },
  });
  if (!pending) throw new AppError("Signup checkout was not found.", 404);
  if (pending.status === "completed" && pending.organizationId) {
    const organization = await prisma.organization.findUnique({ where: { id: pending.organizationId }, select: { name: true, slug: true } });
    return { completed: true, organization, adminEmail: pending.adminEmail };
  }
  if (!["pending", "reconciliation_required", "expired"].includes(pending.status) || !pending.passwordHash) {
    throw new AppError("This signup checkout expired. Start again to create your workspace.", 410);
  }
  // Finish checkouts opened before the local-trial rollout using their original
  // provider subscription. A mandate alone never grants paid access.
  let legacy: { remote: any; paymentId: string; trialing: boolean } | null = null;
  if (pending.razorpaySubscriptionId) {
    if (callback && callback.subscriptionId !== pending.razorpaySubscriptionId) {
      throw new AppError("The subscription does not match this signup.", 400);
    }
    const remote = await fetchRazorpaySubscription(pending.razorpaySubscriptionId);
    if (remote.id !== pending.razorpaySubscriptionId || remote.plan_id !== pending.razorpayPlanId ||
        remote.notes?.supportmi_signup_id !== pending.id || Number(remote.quantity) !== 1 ||
        !["authenticated", "active"].includes(String(remote.status))) {
      throw new AppError("Razorpay has not confirmed this signup subscription.", 409);
    }
    const paymentId = callback?.paymentId ?? remote.payment_id;
    if (typeof paymentId !== "string" || !paymentId.startsWith("pay_")) {
      throw new AppError("The signup payment needs reconciliation.", 409);
    }
    const [payment] = await Promise.all([
      getRazorpayPayment(paymentId),
      verifyRazorpayPlanPrice(pending.razorpayPlanId, Number(pending.grossAmount), pending.currency, pending.billingInterval),
    ]);
    const linked = payment.id === paymentId &&
      (payment.subscription_id === remote.id || remote.payment_id === paymentId);
    const trialing = Boolean(pending.trialEndsAt && pending.trialEndsAt > new Date());
    if (!linked || String(payment.currency).toUpperCase() !== pending.currency ||
        (trialing
          ? !["authorized", "captured"].includes(String(payment.status))
          : remote.status !== "active" || !matchesCapturedPayment(payment, Number(pending.grossAmount), pending.currency))) {
      throw new AppError("The signup payment has not been verified.", 409);
    }
    legacy = { remote, paymentId, trialing };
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
    if (!["pending", "reconciliation_required", "expired"].includes(latest.status) || !latest.passwordHash) throw new AppError("This signup checkout cannot be finalized. Contact SupportMi for account recovery.", 409);

    const [user, orgBySlug] = await Promise.all([
      tx.user.findFirst({ where: { email: latest.adminEmail }, select: { id: true } }),
      tx.organization.findUnique({ where: { slug: latest.organizationSlug }, select: { id: true } }),
    ]);
    if (user || orgBySlug) throw new AppError("The signup details are already in use. Contact SupportMi support.", 409);

    const organization = await tx.organization.create({
      data: { name: latest.organizationName,isNew:true, slug: latest.organizationSlug, status: "ACTIVE", planId: latest.planId, monthKey, ticketCountMonth: 0, billingCountry: latest.billingCountry, billingState: latest.billingState, gstin: latest.gstin },
    });
    await seedOrgCategories(tx, organization.id);
    const roleMap = await seedOrgRoles(tx, organization.id);
    const { branchId: mainBranchId } = await seedOrgStructure(tx, organization.id);
    const admin = await tx.user.create({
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
        branchId: mainBranchId,
      },
      select: { id: true },
    });
    await tx.branchMembership.create({
      data: {
        userId: admin.id,
        branchId: mainBranchId,
        isPrimary: true,
      },
    });
    if (!legacy && (!latest.trialEndsAt || latest.trialEndsAt <= now)) {
      throw new AppError("This signup has no active trial. Contact support to complete billing.", 409);
    }
    const epochDate = (value: unknown) => Number(value) > 0 ? new Date(Number(value) * 1000) : null;
    await tx.organizationSubscription.create({
      data: {
        organizationId: organization.id, planId: latest.planId,
        razorpaySubscriptionId: legacy?.remote.id ?? `trial_${organization.id}`, razorpayPlanId: legacy ? latest.razorpayPlanId : "trial_basic",
        currency: latest.currency, billingInterval: latest.billingInterval, price: latest.price,
        taxableAmount: latest.taxableAmount, taxRateBps: latest.taxRateBps,
        taxAmount: latest.taxAmount, grossAmount: latest.grossAmount, taxJurisdiction: latest.taxJurisdiction,
        status: legacy && !legacy.trialing ? String(legacy.remote.status) : "trialing",
        trialEndsAt: legacy && !legacy.trialing ? null : latest.trialEndsAt,
        currentStart: legacy ? epochDate(legacy.remote.current_start) : now,
        currentEnd: legacy ? epochDate(legacy.remote.current_end) ?? latest.trialEndsAt : latest.trialEndsAt,
        paymentMethod: legacy ? legacy.remote.payment_method ?? null : "complimentary_trial",
        lastPaymentId: legacy?.paymentId ?? null,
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
  signupId: string; razorpayPaymentId: string; razorpaySubscriptionId: string; razorpaySignature: string;
}) {
  if (!verifySubscriptionSignature(input.razorpayPaymentId, input.razorpaySubscriptionId, input.razorpaySignature)) {
    throw new AppError("Razorpay could not verify this signup payment.", 400);
  }
  const signup = await prisma.pendingOrganizationSignup.findUnique({ where: { id: input.signupId } });
  if (!signup ) throw new AppError("Signup checkout was not found.", 404);
  return finalizeSignup(input.signupId, { subscriptionId: input.razorpaySubscriptionId, paymentId: input.razorpayPaymentId });
}

export async function finalizePublicSignupFromWebhook(remote: any) {
  const signupId = String(remote?.notes?.supportmi_signup_id ?? "");
  if (!signupId) return null;
  const signup = await prisma.pendingOrganizationSignup.findUnique({ where: { id: signupId } });
  if (!signup || signup.razorpaySubscriptionId !== remote.id || remote.plan_id !== signup.razorpayPlanId) return null;
  return finalizeSignup(signupId);
}

export async function submitEnterpriseQuote(input: {
  organizationName: string; contactName: string; contactEmail: string; phone: string;
  requestedUsers: number; requestedAdmins: number; expectedTicketsPerMonth: number;
  requestedStorageGb: number; billingInterval: string; currency: string; requirements?: string;
}) {
  const quote = await prisma.$transaction(async (tx) => {
    const created = await tx.enterpriseQuoteRequest.create({
      data: { ...input, contactEmail: input.contactEmail.trim().toLowerCase(), currency: input.currency.toUpperCase(), requirements: input.requirements?.trim() || null },
      select: { id: true, organizationName: true },
    });
    const platformAdmins = await tx.user.findMany({
      where: { role: Role.PLATFORM_SUPER_ADMIN, isActive: true }, select: { id: true },
    });
    if (platformAdmins.length) {
      await tx.notification.createMany({ data: platformAdmins.map(({ id }) => ({
        recipientId: id, eventKey: `quote:${created.id}:${id}`, type: NotificationType.ENTERPRISE_QUOTE_REQUEST,
        title: "New Enterprise quote request",
        body: `${created.organizationName} submitted an Enterprise quote request.`,
        entityType: "EnterpriseQuoteRequest", entityId: created.id,
      })) });
    }
    return created;
  });
  return { requestId: quote.id, organizationName: quote.organizationName };
}
