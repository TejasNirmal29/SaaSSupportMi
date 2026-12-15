import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { NotificationType, Role } from "@prisma/client.ts";
import { seedOrgCategories } from "@/lib/orgCategorySeed.mts";
import { seedOrgRoles, seedOrgStructure } from "@/lib/orgRoleSeed.mts";
import {
  createRazorpaySubscriptionForSignup,
  cancelPendingRazorpaySubscription,
  ensureTaxedRazorpayPlanPrice,
  findSignupAuthorizationPayment,
  fetchRazorpaySubscription,
  getRazorpayPayment,
  getRazorpayKeyId,
  verifyRazorpayPlanPrice,
  verifySubscriptionSignature,
} from "@/modules/orgPlan/billing.mts";

const SIGNUP_TTL_MS = 30 * 60 * 1000;

function fromEpoch(value: unknown): Date | null {
  const epoch = Number(value);
  return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : null;
}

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

// export async function startPublicSignup(input: {
//   organizationName: string; organizationSlug: string; adminName: string; adminEmail: string;
//   adminPhone: string; password: string; planCode: string; currency: string; billingInterval: string;
//   billingCountry: string; billingState?: string; gstin?: string;
// }) {
//   const email = input.adminEmail.trim().toLowerCase();
//   const phone = input.adminPhone.trim();
//   const slug = input.organizationSlug.trim().toLowerCase();
//   const currency = input.currency.toUpperCase();
//   const billingInterval = input.billingInterval;
//   const plan = await prisma.plan.findFirst({
//     where: { code: { equals: "BASIC", not: "ENTERPRISE" }, isActive: true, isPublic: true, prices: { some: { currency, billingInterval } } },
//     include: { prices: { where: { currency, billingInterval }, take: 1 } },
//   });
//   if (!plan) throw new AppError("The selected plan is unavailable.", 404);
//   const price = plan.prices[0];
//   if (!price) throw new AppError(`A ${currency} ${billingInterval} price is not configured for this plan yet.`, 409);
//   const passwordHash = await BcryptService.hashPassword(input.password);
//   const tax = await ensureTaxedRazorpayPlanPrice(plan, price, input.billingCountry);
//   // const razorpayPlanId = tax.razorpayPlanId;

//   const allocation = await prisma.$transaction(async (tx) => {
//     const locks = [`signup-email:${email}`, `signup-phone:${phone}`, `signup-slug:${slug}`].sort();
//     for (const lock of locks) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
//     const [existingUser, existingOrg, pending, priorTrial] = await Promise.all([
//       tx.user.findFirst({ where: { email }, select: { id: true } }),
//       tx.organization.findUnique({ where: { slug }, select: { id: true } }),
//       tx.pendingOrganizationSignup.findFirst({
//         where: { OR: [{ adminEmail: email }, { adminPhone: phone }, { organizationSlug: slug }] },
//         orderBy: { createdAt: "desc" },
//       }),
//       tx.pendingOrganizationSignup.findFirst({
//         where: { trialEndsAt: { not: null }, OR: [{ adminEmail: email }, { adminPhone: phone }] },
//         select: { id: true },
//       }),
//     ]);
//     if (existingUser) throw new AppError("An account already uses this email. Sign in or contact your organization administrator.", 409);
//     if (existingOrg) throw new AppError("That workspace address is already in use.", 409);
//     if (pending && ["pending", "reconciliation_required", "expired", "failed"].includes(pending.status)) return { kind: "existing" as const, pending };

//     const trialDays = billingInterval === "monthly" && !priorTrial ? plan.trialDays : 0;
//     const createdAt = new Date();
//     const signup = await tx.pendingOrganizationSignup.create({
//       data: {
//         organizationName: input.organizationName.trim(), organizationSlug: slug,
//         adminName: input.adminName.trim(), adminEmail: email, adminPhone: phone, passwordHash,
//         planId: plan.id, 
//         currency, 
//         razorpayPlanId:"",
//         billingInterval, price: price.amount,
//         billingCountry: tax.taxJurisdiction, billingState: input.billingState?.trim() || null,
//         gstin: input.gstin?.trim() || null, taxableAmount: tax.taxableAmount,
//         taxRateBps: tax.taxRateBps, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount,
//         taxJurisdiction: tax.taxJurisdiction, expiresAt: new Date(createdAt.getTime() + SIGNUP_TTL_MS),
//         trialEndsAt: trialDays ? new Date(createdAt.getTime() + trialDays * 86_400_000) : null,
//       },
//     });
//     return { kind: "created" as const, signup, trialDays };
//   });

//   if (allocation.kind === "existing") {
//     const signup = allocation.pending;
//     const sameIdentity = signup.adminEmail === email && signup.adminPhone === phone && signup.organizationSlug === slug;
//     if (!signup.razorpaySubscriptionId) {
//       await prisma.pendingOrganizationSignup.update({ where: { id: signup.id }, data: { status: "reconciliation_required" } });
//       throw new AppError("An earlier signup has an uncertain Razorpay result. Contact SupportMi to reconcile it before starting another checkout.", 409);
//     }
//     const remote = await fetchRazorpaySubscription(signup.razorpaySubscriptionId);
//     if (remote.id !== signup.razorpaySubscriptionId || remote.plan_id !== signup.razorpayPlanId || remote.notes?.supportmi_signup_id !== signup.id) {
//       await prisma.pendingOrganizationSignup.update({ where: { id: signup.id }, data: { status: "reconciliation_required" } });
//       throw new AppError("The earlier signup does not match its Razorpay subscription. Contact SupportMi before retrying.", 409);
//     }
//     if (["authenticated", "active"].includes(String(remote.status))) {
//       if (!sameIdentity || !signup.passwordHash) throw new AppError("Razorpay authorized the earlier signup. Contact SupportMi to finish account recovery.", 409);
//       const authorizationPaymentId = remote.payment_id ?? await findSignupAuthorizationPayment(remote, signup.adminPhone, signup.currency);
//       return finalizeSignup(signup.id);
//     }
//     const remoteExpiry = Number(remote.expire_by) * 1000;
//     const canResume = ["created", "pending"].includes(String(remote.status)) && remoteExpiry > Date.now();
//     const sameCheckout = Boolean(
//       sameIdentity && signup.planId === plan.id && signup.currency === currency && signup.billingInterval === billingInterval &&
//       signup.organizationName === input.organizationName.trim() && signup.adminName === input.adminName.trim() &&
//       signup.billingState === (input.billingState?.trim() || null) && signup.gstin === (input.gstin?.trim() || null) &&
//       signup.taxJurisdiction === tax.taxJurisdiction && Number(signup.taxableAmount) === tax.taxableAmount &&
//       Number(signup.taxAmount) === tax.taxAmount && Number(signup.grossAmount) === tax.grossAmount && signup.passwordHash &&
//       await BcryptService.comparePassword(input.password, signup.passwordHash)
//     );
//     if (canResume) {
//       if (!sameCheckout) throw new AppError("A signup checkout is already open for this email, phone, or workspace. Finish it before choosing different details.", 409);
//       const previousPlan = await prisma.plan.findUnique({ where: { id: signup.planId }, select: { code: true, name: true } });
//       const trialDays = signup.trialEndsAt ? Math.max(0, Math.round((signup.trialEndsAt.getTime() - signup.createdAt.getTime()) / 86_400_000)) : 0;
//       return {
//         signupId: signup.id, subscriptionId: signup.razorpaySubscriptionId, keyId: getRazorpayKeyId(),
//         plan: { code: previousPlan?.code, name: previousPlan?.name, price: Number(signup.price), taxableAmount: Number(signup.taxableAmount), taxRateBps: signup.taxRateBps, taxAmount: Number(signup.taxAmount), grossAmount: Number(signup.grossAmount), taxJurisdiction: signup.taxJurisdiction, currency: signup.currency, billingInterval: signup.billingInterval },
//         trialDays, prefill: { name: signup.adminName, email: signup.adminEmail, contact: signup.adminPhone },
//       };
//     }
//     if (["cancelled", "expired"].includes(String(remote.status))) {
//       await prisma.pendingOrganizationSignup.update({ where: { id: signup.id }, data: { status: "reconciled_cancelled", passwordHash: null } });
//     } else {
//       await cancelPendingRazorpaySubscription(signup.razorpaySubscriptionId);
//       await prisma.pendingOrganizationSignup.update({ where: { id: signup.id }, data: { status: "reconciled_cancelled", passwordHash: null } });
//     }
//     return startPublicSignup(input);
//   }

//   const { signup, trialDays } = allocation;
//   let createdRemote: any;
//   // try {
//   //   createdRemote = await createRazorpaySubscriptionForSignup({
//   //     planId: razorpayPlanId,
//   //     subscriptionId: signup.id,
//   //     trialDays,
//   //     billingInterval,
//   //   });
//   //   if (typeof createdRemote?.id !== "string" || !createdRemote.id.startsWith("sub_")) {
//   //     throw new AppError("Razorpay returned an invalid subscription reference.", 502);
//   //   }
//   //   await prisma.pendingOrganizationSignup.update({
//   //     where: { id: signup.id },
//   //     data: { razorpaySubscriptionId: createdRemote.id },
//   //   });
//   //   return {
//   //     signupId: signup.id,
//   //     subscriptionId: createdRemote.id,
//   //     keyId: getRazorpayKeyId(),
//   //     plan: { code: plan.code, name: plan.name, price: Number(price.amount), ...tax, currency, billingInterval },
//   //     trialDays,
//   //     prefill: { name: input.adminName.trim(), email, contact: phone },
//   //   };
//   // } catch (error) {
//   //   await prisma.pendingOrganizationSignup.update({
//   //     where: { id: signup.id }, data: { status: "reconciliation_required", ...(typeof createdRemote?.id === "string" && createdRemote.id.startsWith("sub_") ? { razorpaySubscriptionId: createdRemote.id } : {}) },
//   //   }).catch(() => undefined);
//   //   throw error;
//   // }
// }

export async function startPublicSignup(input: {
  organizationName: string; organizationSlug: string; adminName: string; adminEmail: string;
  adminPhone: string; password: string; planCode: string; currency: string; billingInterval: string;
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
  const tax = await ensureTaxedRazorpayPlanPrice(plan, price, input.billingCountry);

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
    const trialDays = billingInterval === "monthly" && plan.code === "BASIC" && !priorTrial ? plan.trialDays : 0;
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
    if (!signup.passwordHash) {
      await prisma.pendingOrganizationSignup.update({
        where: { id: signup.id },
        data: { passwordHash, status: "pending" },
      });
    }
    return finalizeSignup(signup.id);
  }

  return finalizeSignup(allocation.signup.id);
}

async function finalizeSignup(pendingId: string) {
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
  // if (remote.id !== pending.razorpaySubscriptionId || remote.plan_id !== pending.razorpayPlanId ||
  //     remote.notes?.supportmi_signup_id !== pending.id || Number(remote.quantity) !== 1 || !["authenticated", "active"].includes(String(remote.status))) {
  //   throw new AppError("Razorpay has not authorized this signup subscription.", 409);
  // }
  // const verifiedPaymentId = paymentId ?? remote.payment_id;
  // if (typeof verifiedPaymentId !== "string" || !verifiedPaymentId.startsWith("pay_")) {
  //   throw new AppError("Razorpay has not confirmed a subscription authorization payment.", 409);
  // }
  // const [providerPayment] = await Promise.all([
  //   getRazorpayPayment(verifiedPaymentId),
  //   verifyRazorpayPlanPrice(pending.razorpayPlanId, Number(pending.grossAmount), pending.currency, pending.billingInterval),
  // ]);
  // if (providerPayment.id !== verifiedPaymentId || (providerPayment.subscription_id && providerPayment.subscription_id !== remote.id) ||
  //     String(providerPayment.currency).toUpperCase() !== pending.currency ||
  //     !["authorized", "captured", "refunded"].includes(String(providerPayment.status))) {
  //   throw new AppError("The subscription authorization payment does not match this signup.", 409);
  // }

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
    // await tx.organizationSubscription.create({
    //   data: {
    //     organizationId: organization.id,
    //     planId: latest.planId,
    //     razorpaySubscriptionId: remote.id,
    //     razorpayPlanId: latest.razorpayPlanId,
    //     currency: latest.currency,
    //     billingInterval: latest.billingInterval,
    //     price: latest.price,
    //     taxableAmount: latest.taxableAmount,
    //     taxRateBps: latest.taxRateBps,
    //     taxAmount: latest.taxAmount,
    //     grossAmount: latest.grossAmount,
    //     taxJurisdiction: latest.taxJurisdiction,
    //     status: latest.trialEndsAt && latest.trialEndsAt > now ? "trialing" : String(remote.status),
    //     trialEndsAt: latest.trialEndsAt,
    //     currentStart: fromEpoch(remote.current_start),
    //     currentEnd: fromEpoch(remote.current_end),
    //     lastPaymentId: verifiedPaymentId,
    //   },
    // });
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
  // const remote = await fetchRazorpaySubscription(input.razorpaySubscriptionId);
  return finalizeSignup(input.signupId);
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
