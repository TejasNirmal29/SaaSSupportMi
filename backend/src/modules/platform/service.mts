import { prisma } from "@/lib/prisma.mts";
import { annualBasePrice } from "@/modules/orgPlan/money.mts";
import { resolveEnterprisePricing } from "@/modules/orgPlan/enterprisePricing.mts";
import { createHash, randomUUID } from "node:crypto";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { seedOrgCategories } from "@/lib/orgCategorySeed.mts";
import { seedOrgRoles, seedOrgStructure } from "@/lib/orgRoleSeed.mts";
import { amountToRazorpaySubunits } from "@/modules/orgPlan/billingMath.mts";
import { calculateSubscriptionTax } from "@/modules/orgPlan/subscriptionTax.mts";
import { cancelRazorpayForPlatformOverride, createRazorpayPlanPrice, ensureRazorpayPlanPrice, ensureTaxedRazorpayPlanPrice, verifyRazorpayPlanPrice } from "@/modules/orgPlan/billing.mts";
import { assertPlanQuota } from "@/modules/orgPlan/planQuota.mts";
import { hasSubscriptionAccess } from "@/lib/subscriptionAccess.mts";
import { resolveProvisioningTerms } from "./provisioning.mts";
import {
  AuditAction,
  ActorType,
  Role,
  OrganizationStatus,
  type Prisma,
} from "@prisma/client.ts";
import type { JWTPayload } from "@/lib/jwt.mts";
import type {
  CreateOrganizationDtoType,
  UpdateOrganizationDtoType,
  CreatePlanDtoType,
  UpdatePlanDtoType,
  CreatePlatformOperatorDtoType,
  UpdatePlatformOperatorDtoType,
  PlatformAuditQueryDtoType,
  CreateEnterprisePlanOfferDtoType,
  UpdateEnterprisePlanOfferDtoType,
} from "./dto.mts";

function currentUtcMonthKey(): number {
  const now = new Date();
  return now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
}

class PlatformService {
  async planPricePreview(input: { planCode: string; billingInterval: string; currency: string; country: string }) {
    const plan = await prisma.plan.findUnique({ where: { code: input.planCode } });
    if (!plan?.isActive || plan.code === "CUSTOMIZE") throw new AppError("Paid plan not found.", 404);
    const price = await prisma.planPrice.findUnique({ where: { planId_billingInterval_currency: {
      planId: plan.id, billingInterval: input.billingInterval, currency: input.currency,
    } } });
    if (!price || Number(price.amount) <= 0) throw new AppError("The selected price is unavailable.", 409);
    return {
      ...calculateSubscriptionTax({ baseAmount: Number(price.amount), currency: input.currency, country: input.country }),
      currency: input.currency, billingInterval: input.billingInterval,
    };
  }

  async listPlans() {
    return prisma.plan.findMany({
      orderBy: [{ sortOrder: "asc" }, { isActive: "desc" }, { code: "asc" }],
      include: { prices: { orderBy: [{ billingInterval: "asc" }, { currency: "asc" }] }, taxPlanMappings: { orderBy: [{ billingInterval: "asc" }, { currency: "asc" }] } },
    });
  }

  async syncPlanRazorpayMappings(code: string, actor: JWTPayload, ip?: string) {
    const plan = await prisma.plan.findUnique({
      where: { code: code.toUpperCase() },
      include: { prices: { orderBy: [{ billingInterval: "asc" }, { currency: "asc" }] } },
    });
    if (!plan) throw new AppError("Plan not found", 404);

    const prices = plan.prices.filter((price) => Number(price.amount) > 0);
    const results = [];
    for (const price of prices) {
      try {
        const basePlanId = await ensureRazorpayPlanPrice(plan, price);
        const taxed = await ensureTaxedRazorpayPlanPrice(plan, { ...price, razorpayPlanId: basePlanId }, "IN");
        results.push({
          currency: price.currency,
          billingInterval: price.billingInterval,
          basePlanId,
          checkoutPlanId: taxed.razorpayPlanId,
          baseAmount: Number(price.amount),
          checkoutAmount: taxed.grossAmount,
          status: "synced" as const,
        });
      } catch (error) {
        results.push({
          currency: price.currency,
          billingInterval: price.billingInterval,
          status: "failed" as const,
          message: error instanceof AppError
            ? error.message
            : "Could not verify or repair this mapping with the configured Razorpay account.",
        });
      }
    }

    void AuditService.log({
      action: AuditAction.PLAN_UPDATED,
      entityType: "Plan",
      entityId: plan.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: null,
      detail: {
        code: plan.code,
        action: "razorpay_mapping_sync",
        synced: results.filter((row) => row.status === "synced").length,
        failed: results.filter((row) => row.status === "failed").length,
      },
      ipAddress: ip,
    }).catch(console.error);

    return {
      planCode: plan.code,
      configuredMode: process.env.RAZORPAY_KEY_ID?.trim().startsWith("rzp_live_")
        ? "live"
        : process.env.RAZORPAY_KEY_ID?.trim().startsWith("rzp_test_")
          ? "test"
          : "not configured",
      total: prices.length,
      synced: results.filter((row) => row.status === "synced").length,
      failed: results.filter((row) => row.status === "failed").length,
      results,
    };
  }

  async listEnterpriseQuotes() {
    return prisma.enterpriseQuoteRequest.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 200 });
  }

  async listEnterpriseOffers() {
    await prisma.organizationPlanOffer.updateMany({ where: { status: "offered", expiresAt: { lt: new Date() } }, data: { status: "expired" } });
    return prisma.organizationPlanOffer.findMany({
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        plan: { include: { prices: { orderBy: [{ billingInterval: "asc" }, { currency: "asc" }] }, taxPlanMappings: { orderBy: [{ billingInterval: "asc" }, { currency: "asc" }] } } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 300,
    });
  }

  async createEnterpriseOffer(dto: CreateEnterprisePlanOfferDtoType, actor: JWTPayload) {
    dto = resolveEnterprisePricing(dto);
    const requestHash = createHash("sha256")
      .update(JSON.stringify(Object.entries(dto).filter(([key]) => key !== "idempotencyKey" && !(key === "monthlyBaseAmount" && dto.billingInterval === "monthly")).sort(([left], [right]) => left.localeCompare(right))))
      .digest("hex");
    amountToRazorpaySubunits(dto.amount, dto.currency);
    const [organization, template] = await Promise.all([
      prisma.organization.findUnique({ where: { id: dto.organizationId }, select: { id: true, name: true, billingCountry: true } }),
      dto.reusePlanId ? Promise.resolve(null) : prisma.plan.findUnique({ where: { code: "ENTERPRISE" } }),
    ]);
    if (!organization) throw new AppError("Organization not found", 404);
    if (!dto.reusePlanId && !template) throw new AppError("The Enterprise base plan is missing. Restore it before creating a custom offer.", 409);
    const tax = calculateSubscriptionTax({ baseAmount: dto.amount, currency: dto.currency, country: organization.billingCountry });
    const code = `ENT_${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dto.idempotencyKey}, 0))`;
      const existingOffer = await tx.organizationPlanOffer.findUnique({ where: { idempotencyKey: dto.idempotencyKey }, include: { plan: true, organization: { select: { id: true, name: true, slug: true } } } });
      if (existingOffer) {
        if (existingOffer.requestHash !== requestHash) throw new AppError("This idempotency key was already used for a different Enterprise offer request.", 409);
        return { offer: existingOffer, created: false };
      }
      let planId: string;
      if (dto.reusePlanId) {
        const reusable = await tx.plan.findUnique({
          where: { id: dto.reusePlanId },
          include: { prices: true },
        });
        if (!reusable || !reusable.code.startsWith("ENT_") || !reusable.isActive || reusable.isPublic) {
          throw new AppError("Choose an active private Enterprise plan to reuse.", 409);
        }
        const matchingPrice = reusable.prices.find((price: { billingInterval: string; currency: string; amount: unknown }) =>
          price.billingInterval === dto.billingInterval && price.currency === dto.currency &&
          amountToRazorpaySubunits(Number(price.amount), price.currency) === amountToRazorpaySubunits(dto.amount, dto.currency),
        );
        if (!matchingPrice) {
          throw new AppError("The selected Enterprise plan must have the same currency, billing period, and recurring price as this offer.", 409);
        }
        planId = reusable.id;
      } else {
        const plan = await tx.plan.create({ data: {
          code, name: dto.name, description: dto.description ?? null,
          supportTier: dto.supportTier ?? template!.supportTier,
          sortOrder: Math.max(template!.sortOrder + 1000, 1000),
          maxAgents: dto.maxAgents === undefined ? template!.maxAgents : dto.maxAgents,
          maxOrgAdmins: dto.maxOrgAdmins === undefined ? template!.maxOrgAdmins : dto.maxOrgAdmins,
          maxBranches: template!.maxBranches,
          maxTicketsMonth: dto.maxTicketsMonth === undefined ? template!.maxTicketsMonth : dto.maxTicketsMonth,
          maxContacts: dto.maxContacts === undefined ? template!.maxContacts : dto.maxContacts,
          storageMb: dto.storageMb === undefined ? template!.storageMb : dto.storageMb,
          monthlyPriceInr: dto.currency === "INR" ? Math.round(dto.monthlyBaseAmount!) : 0,
          trialDays: 0, isActive: true, isPublic: false,
          featureTicketing: dto.featureTicketing ?? template!.featureTicketing,
          featureAssignAgents: dto.featureAssignAgents ?? template!.featureAssignAgents,
          featureEmailNotifications: dto.featureEmailNotifications ?? template!.featureEmailNotifications,
          featureAuditLogs: dto.featureAuditLogs ?? template!.featureAuditLogs,
          featureRbac: dto.featureRbac ?? template!.featureRbac,
          featureReports: dto.featureReports ?? template!.featureReports,
          featureSla: dto.featureSla ?? template!.featureSla,
          featureMfa: dto.featureMfa ?? template!.featureMfa,
          featureMultiBranch: dto.featureMultiBranch ?? template!.featureMultiBranch,
          featureLiveChat: dto.featureLiveChat ?? template!.featureLiveChat,
        } });
        planId = plan.id;
        for (const [billingInterval, amount] of [["monthly", dto.monthlyBaseAmount!], ["yearly", annualBasePrice(dto.monthlyBaseAmount!, dto.currency)]] as const) {
          await tx.planPrice.create({ data: { planId, billingInterval, currency: dto.currency, amount } });
        }
      }
      const offer = await tx.organizationPlanOffer.create({ data: {
        idempotencyKey: dto.idempotencyKey, requestHash, organizationId: organization.id, planId, billingInterval: dto.billingInterval,
        currency: dto.currency, baseAmount: dto.amount, taxableAmount: tax.taxableAmount,
        taxRateBps: tax.taxRateBps, taxAmount: tax.taxAmount, grossAmount: tax.grossAmount,
        taxJurisdiction: tax.taxJurisdiction, expiresAt: new Date(dto.expiresAt),
        terms: dto.terms ?? null, createdBy: actor.id,
      }, include: { plan: true, organization: { select: { id: true, name: true, slug: true } } } });
      return { offer, created: true };
    });
    const offer = result.offer;
    if (result.created) void AuditService.log({
      action: AuditAction.PLAN_CREATED, entityType: "OrganizationPlanOffer", entityId: offer.id,
      actorName: actor.name, actorType: ActorType.USER, performedByUserId: actor.id,
      organizationId: organization.id,
      detail: { offerId: offer.id, planCode: offer.plan.code, currency: offer.currency, billingInterval: offer.billingInterval, grossAmount: Number(offer.grossAmount) },
    }).catch(console.error);
    return offer;
  }

  async updateEnterpriseOffer(id: string, dto: UpdateEnterprisePlanOfferDtoType, actor: JWTPayload) {
    dto = resolveEnterprisePricing(dto);
    amountToRazorpaySubunits(dto.amount, dto.currency);
    const organization = await prisma.organization.findUnique({
      where: { id: dto.organizationId },
      select: { id: true, name: true, billingCountry: true },
    });
    if (!organization) throw new AppError("Organization not found", 404);
    const tax = calculateSubscriptionTax({ baseAmount: dto.amount, currency: dto.currency, country: organization.billingCountry });

    const offer = await prisma.$transaction(async (tx) => {
      const existing = await tx.organizationPlanOffer.findUnique({
        where: { id },
        include: { plan: { include: { _count: { select: { enterpriseOffers: true, organizations: true, subscriptions: true } } } } },
      });
      if (!existing) throw new AppError("Enterprise offer not found", 404);
      if (existing.status !== "offered" || existing.expiresAt <= new Date()) {
        throw new AppError("Only an unexpired offer that has not entered checkout can be edited.", 409);
      }

      const activeOperation = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "organization_billing_operations"
        WHERE "organizationId" = ${existing.organizationId}
          AND "metadata"->>'offerId' = ${id}
          AND "status" IN ('creating', 'pending', 'authorized', 'payment_captured', 'reconciliation_required')
        LIMIT 1
      `;
      if (activeOperation.length) throw new AppError("This Enterprise offer has an active billing operation and cannot be edited.", 409);

      const template = await tx.plan.findUnique({ where: { code: "ENTERPRISE" } });
      if (!template) throw new AppError("The Enterprise base plan is missing. Restore it before editing a custom offer.", 409);
      const monthlyPriceInr = dto.currency === "INR" ? Math.round(dto.monthlyBaseAmount!) : 0;
      const planChanges = {
        name: dto.name,
        description: dto.description ?? null,
        supportTier: dto.supportTier ?? existing.plan.supportTier ?? template.supportTier,
        monthlyPriceInr,
        maxAgents: dto.maxAgents === undefined ? existing.plan.maxAgents : dto.maxAgents,
        maxOrgAdmins: dto.maxOrgAdmins === undefined ? existing.plan.maxOrgAdmins : dto.maxOrgAdmins,
        maxBranches: existing.plan.maxBranches,
        maxTicketsMonth: dto.maxTicketsMonth === undefined ? existing.plan.maxTicketsMonth : dto.maxTicketsMonth,
        maxContacts: dto.maxContacts === undefined ? existing.plan.maxContacts : dto.maxContacts,
        storageMb: dto.storageMb === undefined ? existing.plan.storageMb : dto.storageMb,
        featureTicketing: dto.featureTicketing ?? existing.plan.featureTicketing,
        featureAssignAgents: dto.featureAssignAgents ?? existing.plan.featureAssignAgents,
        featureEmailNotifications: dto.featureEmailNotifications ?? existing.plan.featureEmailNotifications,
        featureAuditLogs: dto.featureAuditLogs ?? existing.plan.featureAuditLogs,
        featureRbac: dto.featureRbac ?? existing.plan.featureRbac,
        featureReports: dto.featureReports ?? existing.plan.featureReports,
        featureSla: dto.featureSla ?? existing.plan.featureSla,
        featureMfa: dto.featureMfa ?? existing.plan.featureMfa,
        featureMultiBranch: dto.featureMultiBranch ?? existing.plan.featureMultiBranch,
        featureLiveChat: dto.featureLiveChat ?? existing.plan.featureLiveChat,
      };
      const counts = existing.plan._count;
      const isShared = counts && (counts.enterpriseOffers > 1 || counts.organizations > 0 || counts.subscriptions > 0);
      let planId = existing.planId;
      if (isShared) {
        // Reused plans may be referenced by other organizations. Fork before
        // editing so one customer's offer cannot change another customer's limits.
        const plan = await tx.plan.create({ data: {
          code: `ENT_${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`,
          ...planChanges,
          sortOrder: Math.max(template.sortOrder + 1000, 1000),
          trialDays: 0,
          isActive: true,
          isPublic: false,
        } });
        planId = plan.id;
      } else {
        await tx.plan.update({ where: { id: existing.planId }, data: planChanges });
      }
      await tx.planPrice.deleteMany({ where: { planId } });
      for (const [billingInterval, amount] of [["monthly", dto.monthlyBaseAmount!], ["yearly", annualBasePrice(dto.monthlyBaseAmount!, dto.currency)]] as const) {
        await tx.planPrice.create({ data: { planId, billingInterval, currency: dto.currency, amount } });
      }
      await tx.razorpayTaxPlanMapping.deleteMany({ where: { planId } });
      return tx.organizationPlanOffer.update({
        where: { id },
        data: {
          organizationId: organization.id,
          planId,
          billingInterval: dto.billingInterval,
          currency: dto.currency,
          baseAmount: dto.amount,
          taxableAmount: tax.taxableAmount,
          taxRateBps: tax.taxRateBps,
          taxAmount: tax.taxAmount,
          grossAmount: tax.grossAmount,
          taxJurisdiction: tax.taxJurisdiction,
          expiresAt: new Date(dto.expiresAt),
          terms: dto.terms ?? null,
        },
        include: { plan: true, organization: { select: { id: true, name: true, slug: true } } },
      });
    });

    void AuditService.log({
      action: AuditAction.PLAN_UPDATED,
      entityType: "OrganizationPlanOffer",
      entityId: offer.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: organization.id,
      detail: { offerId: offer.id, planCode: offer.plan.code, currency: offer.currency, billingInterval: offer.billingInterval, grossAmount: Number(offer.grossAmount) },
    }).catch(console.error);
    return offer;
  }

  async updateEnterpriseQuoteStatus(id: string, status: string) {
    const quote = await prisma.enterpriseQuoteRequest.findUnique({ where: { id } });
    if (!quote) throw new AppError("Enterprise quote request not found", 404);
    return prisma.enterpriseQuoteRequest.update({ where: { id }, data: { status } });
  }

  private async savePlanPrices(planId: string, rows: CreatePlanDtoType["priceMappings"] | UpdatePlanDtoType["priceMappings"]) {
    if (!rows) return;
    const normalized = rows.map(row => ({ ...row }));
    for (const monthly of rows.filter(row => row.billingInterval === "monthly" && row.amount != null)) {
      const amount = annualBasePrice(monthly.amount!, monthly.currency);
      const annual = normalized.find(row => row.currency === monthly.currency && row.billingInterval === "yearly");
      if (annual) {
        if (annual.amount !== amount) {
          annual.amount = amount;
          annual.razorpayPlanId = null;
        }
      } else {
        normalized.push({ currency: monthly.currency, billingInterval: "yearly", amount, razorpayPlanId: null });
      }
    }
    for (const row of normalized) {
      const where = { planId_billingInterval_currency: { planId, billingInterval: row.billingInterval, currency: row.currency } };
      if (row.amount == null) {
        if (row.razorpayPlanId) throw new AppError("Configure a price before linking a Razorpay plan ID.", 409);
        await prisma.planPrice.deleteMany({ where: where.planId_billingInterval_currency });
        continue;
      }
      const existing = await prisma.planPrice.findUnique({ where });
      const amountChanged = Boolean(existing && Number(existing.amount) !== row.amount);
      const requestedId = row.razorpayPlanId === undefined
        ? existing?.razorpayPlanId ?? null
        : row.razorpayPlanId?.trim() || null;
      if (row.amount === 0 && requestedId) throw new AppError("Zero-price plans cannot link to Razorpay.", 400);
      let razorpayPlanId = requestedId;
      // Razorpay plan amounts are immutable. Create/reuse the new matching
      // provider plan before changing the local mapping; the old ID remains
      // attached to existing subscriptions and is never deleted.
      if (row.amount === 0) {
        razorpayPlanId = null;
      } else if (amountChanged || !razorpayPlanId) {
        const plan = await prisma.plan.findUniqueOrThrow({ where: { id: planId }, select: { id: true, code: true, name: true, description: true } });
        razorpayPlanId = await createRazorpayPlanPrice({ plan, amount: row.amount, currency: row.currency, billingInterval: row.billingInterval });
      } else if (razorpayPlanId !== existing?.razorpayPlanId) {
        await verifyRazorpayPlanPrice(razorpayPlanId, row.amount, row.currency, row.billingInterval);
      }
      if (razorpayPlanId) {
        const duplicate = await prisma.planPrice.findUnique({ where: { razorpayPlanId }, select: { id: true } });
        if (duplicate && duplicate.id !== existing?.id) {
          throw new AppError("This Razorpay plan ID is already assigned to another price mapping.", 409);
        }
      }
      await prisma.planPrice.upsert({
        where,
        create: { planId, billingInterval: row.billingInterval, currency: row.currency, amount: row.amount, razorpayPlanId },
        update: { amount: row.amount, razorpayPlanId },
      });
    }
  }

  async createPlan(dto: CreatePlanDtoType, actor: JWTPayload, ip?: string) {
    const code = dto.code.toUpperCase();
    const exists = await prisma.plan.findUnique({ where: { code } });
    if (exists) throw new AppError("Plan code already exists", 409);

    const { priceMappings, ...planDto } = dto;
    const plan = await prisma.plan.create({
      data: {
        ...planDto,
        code,
        description: planDto.description ?? null,
        supportTier: planDto.supportTier ?? null,
        sortOrder: planDto.sortOrder ?? 0,
        maxAgents: planDto.maxAgents ?? null,
        maxOrgAdmins: planDto.maxOrgAdmins ?? null,
        maxBranches: planDto.maxBranches ?? null,
        maxTicketsMonth: planDto.maxTicketsMonth ?? null,
        maxContacts: planDto.maxContacts ?? null,
        storageMb: planDto.storageMb ?? null,
        monthlyPriceInr: planDto.monthlyPriceInr ?? 0,
        trialDays: planDto.trialDays ?? 0,
      },
    });
    try {
      await this.savePlanPrices(plan.id, priceMappings ?? [{ currency: "INR", billingInterval: "monthly", amount: plan.monthlyPriceInr }]);
    } catch (error) {
      // A provider failure must not leave a locally-created plan visible.
      await prisma.plan.delete({ where: { id: plan.id } }).catch(() => undefined);
      throw error;
    }

    void AuditService.log({
      action: AuditAction.PLAN_CREATED,
      entityType: "Plan",
      entityId: plan.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: null,
      detail: { code: plan.code, name: plan.name },
      ipAddress: ip,
    }).catch(console.error);

    return plan;
  }

  async updatePlan(
    code: string,
    dto: UpdatePlanDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const existing = await prisma.plan.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!existing) throw new AppError("Plan not found", 404);
    const hasOpenOffer = await prisma.organizationPlanOffer.findFirst({ where: { planId: existing.id, status: { in: ["offered", "accepted"] }, expiresAt: { gt: new Date() } }, select: { id: true } });
    if (hasOpenOffer && Object.keys(dto).length > 0) throw new AppError("This plan has an open Enterprise offer. Close or let the offer expire before editing its terms.", 409);
    if (dto.isPublic === true && await prisma.organizationPlanOffer.findFirst({ where: { planId: existing.id }, select: { id: true } })) {
      throw new AppError("An organization specific Enterprise plan cannot be made public.", 409);
    }
    const { priceMappings, ...planDto } = dto;
    const plan = await prisma.plan.update({
      where: { code: existing.code },
      data: {
        ...planDto,
        ...(planDto.monthlyPriceInr !== undefined && planDto.monthlyPriceInr !== existing.monthlyPriceInr ? { razorpayPlanId: null } : {}),
      },
    });
    await this.savePlanPrices(plan.id, priceMappings ?? (planDto.monthlyPriceInr !== undefined ? [{ currency: "INR", billingInterval: "monthly", amount: planDto.monthlyPriceInr }] : undefined));

    void AuditService.log({
      action: AuditAction.PLAN_UPDATED,
      entityType: "Plan",
      entityId: plan.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: null,
      detail: { code: plan.code, changes: dto as Record<string, unknown> },
      ipAddress: ip,
    }).catch(console.error);

    return plan;
  }

  async getDashboard() {
    const [orgTotal, activeOrgs, suspendedOrgs, trialOrgs, userTotal, plans] =
      await Promise.all([
        prisma.organization.count(),
        prisma.organization.count({
          where: { status: OrganizationStatus.ACTIVE },
        }),
        prisma.organization.count({
          where: { status: OrganizationStatus.SUSPENDED },
        }),
        prisma.organization.count({
          where: { status: OrganizationStatus.TRIAL },
        }),
        prisma.user.count({
          where: { organizationId: { not: null } },
        }),
        prisma.plan.findMany({ orderBy: { code: "asc" } }),
      ]);

    const recentOrgs = await prisma.organization.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      include: {
        plan: true,
        _count: { select: { users: true } },
      },
    });

    return {
      stats: {
        organizations: orgTotal,
        activeOrganizations: activeOrgs,
        suspendedOrganizations: suspendedOrgs,
        trialOrganizations: trialOrgs,
        totalUsers: userTotal,
        plans: plans.length,
      },
      recentOrganizations: recentOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status,
        plan: o.plan,
        users: o._count.users,
        createdAt: o.createdAt,
      })),
    };
  }

  async listOrganizations() {
    const orgs = await prisma.organization.findMany({
      include: {
        plan: true,
        subscriptions: {
          where: { status: { notIn: ["created", "failed"] } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { status: true, currency: true, billingInterval: true, currentEnd: true, paymentMethod: true },
        },
        _count: {
          select: {
            customers: true,
            tickets: true,
            users: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const orgIds = orgs.map((o) => o.id);
    const [agentCounts, orgAdminCounts] = await Promise.all([
      prisma.user.groupBy({
        by: ["organizationId"],
        where: {
          organizationId: { in: orgIds },
          role: Role.EMPLOYEE,
          isActive: true,
        },
        _count: { _all: true },
      }),
      prisma.user.groupBy({
        by: ["organizationId"],
        where: {
          organizationId: { in: orgIds },
          role: Role.ORG_ADMIN,
          isActive: true,
        },
        _count: { _all: true },
      }),
    ]);
    const agentsByOrg = new Map(
      agentCounts.map((row) => [row.organizationId!, row._count._all]),
    );
    const orgAdminsByOrg = new Map(
      orgAdminCounts.map((row) => [row.organizationId!, row._count._all]),
    );

    const monthKey = currentUtcMonthKey();
    return orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      status: o.status,
      subscriptionEndsOn: o.subscriptionEndsOn,
      subscription: o.subscriptions[0] ?? null,
      monthKey: o.monthKey,
      ticketCountMonth:
        o.monthKey === monthKey ? o.ticketCountMonth : 0,
      storageUsedBytes: o.storageUsedBytes.toString(),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      plan: {
        id: o.plan.id,
        code: o.plan.code,
        name: o.plan.name,
        description: o.plan.description,
        supportTier: o.plan.supportTier,
        maxAgents: o.plan.maxAgents,
        maxOrgAdmins: o.plan.maxOrgAdmins,
        maxTicketsMonth: o.plan.maxTicketsMonth,
        maxContacts: o.plan.maxContacts,
        storageMb: o.plan.storageMb,
        featureTicketing: o.plan.featureTicketing,
        featureAssignAgents: o.plan.featureAssignAgents,
        featureEmailNotifications: o.plan.featureEmailNotifications,
        featureAuditLogs: o.plan.featureAuditLogs,
        featureRbac: o.plan.featureRbac,
        featureReports: o.plan.featureReports,
        featureSla: o.plan.featureSla,
        featureMfa: o.plan.featureMfa,
        featureMultiBranch: o.plan.featureMultiBranch,
        featureLiveChat: o.plan.featureLiveChat,
      },
      usage: {
        agents: agentsByOrg.get(o.id) ?? 0,
        orgAdmins: orgAdminsByOrg.get(o.id) ?? 0,
        contacts: o._count.customers,
        tickets: o._count.tickets,
        users: o._count.users,
        ticketsThisMonth:
          o.monthKey === monthKey ? o.ticketCountMonth : 0,
        storageUsedMb: Number(o.storageUsedBytes / (1024n * 1024n)),
        storageUsedBytes: o.storageUsedBytes.toString(),
      },
    }));
  }

  async getOrganization(id: string) {
    const org = await prisma.organization.findUnique({
      where: { id },
      include: {
        plan: true,
        subscriptions: {
          where: { status: { notIn: ["created", "failed"] } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { status: true, currency: true, billingInterval: true, currentEnd: true, paymentMethod: true },
        },
        users: {
          where: { role: Role.ORG_ADMIN },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            isActive: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            customers: true,
            tickets: true,
            users: true,
          },
        },
      },
    });
    if (!org) throw new AppError("Organization not found", 404);

    const [agentCount, customerCount, orgAdminCount] = await Promise.all([
      prisma.user.count({
        where: { organizationId: id, role: Role.EMPLOYEE, isActive: true },
      }),
      prisma.customer.count({
        where: { organizationId: id, isActive: true },
      }),
      prisma.user.count({
        where: { organizationId: id, role: Role.ORG_ADMIN, isActive: true },
      }),
    ]);
    const monthKey = currentUtcMonthKey();

    const { subscriptions, ...organization } = org;
    return {
      ...organization,
      subscription: subscriptions[0] ?? null,
      storageUsedBytes: org.storageUsedBytes.toString(),
      usage: {
        agents: agentCount,
        contacts: customerCount,
        orgAdmins: orgAdminCount,
        tickets: org._count.tickets,
        ticketsThisMonth:
          org.monthKey === monthKey ? org.ticketCountMonth : 0,
      },
    };
  }

  async createOrganization(
    dto: CreateOrganizationDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const plan = await prisma.plan.findUnique({ where: { code: dto.planCode } });
    if (!plan) throw new AppError("Plan not found", 404);
    const price = await prisma.planPrice.findUnique({ where: { planId_billingInterval_currency: {
      planId: plan.id, billingInterval: dto.billingInterval, currency: dto.currency,
    } } });
    const terms = resolveProvisioningTerms({
      plan, price, currency: dto.currency, billingInterval: dto.billingInterval,
      billingMode: dto.billingMode, endsOn: dto.subscriptionEndsOn, defaultFreeYear: true,
    });

    const slugTaken = await prisma.organization.findUnique({
      where: { slug: dto.slug },
    });
    if (slugTaken) throw new AppError("Organization slug already in use", 409);

    const passwordHash = await BcryptService.hashPassword(dto.adminPassword);
    const now = new Date();
    const monthKey = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;

    const org = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          status: dto.status ?? OrganizationStatus.ACTIVE,
          billingCountry: dto.billingCountry || "UNKNOWN",
          billingState: dto.billingState ?? null,
          gstin: dto.gstin ?? null,
          subscriptionEndsOn: null,
          planId: plan.id,
          monthKey,
          ticketCountMonth: 0,
        },
      });

      const { billingMode, end, amount } = terms;
      const tax = calculateSubscriptionTax({ baseAmount: amount, currency: dto.currency, country: dto.billingCountry });
      await tx.organizationSubscription.create({ data: {
        organizationId: created.id, planId: plan.id, razorpaySubscriptionId: `manual_${randomUUID()}`,
        razorpayPlanId: "platform_managed", currency: dto.currency, billingInterval: dto.billingInterval,
        price: amount, ...tax, status: billingMode === "unpaid" ? "unpaid" : "active",
        currentStart: now, currentEnd: end, paymentMethod: "platform_managed",
      } });

      await seedOrgCategories(tx, created.id);
      const roleMap = await seedOrgRoles(tx, created.id);
      const { branchId: mainBranchId } = await seedOrgStructure(tx, created.id);

      const admin = await tx.user.create({
        data: {
          name: dto.adminName,
          email: dto.adminEmail,
          phone: dto.adminPhone,
          passwordHash,
          role: Role.ORG_ADMIN,
          isSystemAdmin: true,
          isActive: true,
          organizationId: created.id,
          orgRoleId: roleMap["org-owner"],
          branchId: mainBranchId,
        },
      });

      await tx.branchMembership.create({
        data: {
          userId: admin.id,
          branchId: mainBranchId,
          isPrimary: true,
        },
      });

      return created;
    });

    void AuditService.log({
      action: AuditAction.ORG_CREATED,
      entityType: "Organization",
      entityId: org.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: org.id,
      detail: {
        name: org.name,
        slug: org.slug,
        planCode: dto.planCode,
        adminEmail: dto.adminEmail,
      },
      ipAddress: ip,
    }).catch(console.error);

    void AuditService.log({
      action: AuditAction.PLAN_ASSIGNED,
      entityType: "Organization",
      entityId: org.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId: org.id,
      detail: { planCode: dto.planCode },
      ipAddress: ip,
    }).catch(console.error);

    return this.getOrganization(org.id);
  }

  async updateOrganization(
    id: string,
    dto: UpdateOrganizationDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const existing = await prisma.organization.findUnique({
      where: { id },
      include: { plan: true },
    });
    if (!existing) throw new AppError("Organization not found", 404);

    const plan = dto.planCode ? await prisma.plan.findUnique({ where: { code: dto.planCode.toUpperCase() } }) : null;
    if (dto.planCode && !plan) throw new AppError("Plan not found", 404);
    if (plan && plan.id !== existing.planId) throw new AppError("Use Assign Plan to change an organization’s subscription.", 409);
    if (dto.subscriptionEndsOn !== undefined) {
      throw new AppError("Use Assign Plan to change subscription validity.", 409);
    }
    const updated = await prisma.organization.update({
      where: { id },
      data: {
        ...(plan && { planId: plan.id }),
        ...(dto.billingCountry !== undefined && { billingCountry: dto.billingCountry }),
        ...(dto.billingState !== undefined && { billingState: dto.billingState }),
        ...(dto.gstin !== undefined && { gstin: dto.gstin }),
        ...(dto.subscriptionEndsOn !== undefined && { subscriptionEndsOn: dto.subscriptionEndsOn ? new Date(dto.subscriptionEndsOn) : null }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });

    if (dto.status === OrganizationStatus.SUSPENDED) {
      void AuditService.log({
        action: AuditAction.ORG_SUSPENDED,
        entityType: "Organization",
        entityId: id,
        actorName: actor.name,
        actorType: ActorType.USER,
        performedByUserId: actor.id,
        organizationId: id,
        ipAddress: ip,
      }).catch(console.error);
    } else if (
      dto.status === OrganizationStatus.ACTIVE &&
      existing.status === OrganizationStatus.SUSPENDED
    ) {
      void AuditService.log({
        action: AuditAction.ORG_ACTIVATED,
        entityType: "Organization",
        entityId: id,
        actorName: actor.name,
        actorType: ActorType.USER,
        performedByUserId: actor.id,
        organizationId: id,
        ipAddress: ip,
      }).catch(console.error);
    } else {
      void AuditService.log({
        action: AuditAction.ORG_UPDATED,
        entityType: "Organization",
        entityId: id,
        actorName: actor.name,
        actorType: ActorType.USER,
        performedByUserId: actor.id,
        organizationId: id,
        detail: dto as Record<string, unknown>,
        ipAddress: ip,
      }).catch(console.error);
    }

    return this.getOrganization(updated.id);
  }

  async suspendOrganization(id: string, actor: JWTPayload, ip?: string) {
    return this.updateOrganization(
      id,
      { status: OrganizationStatus.SUSPENDED },
      actor,
      ip,
    );
  }

  async activateOrganization(id: string, actor: JWTPayload, ip?: string) {
    return this.updateOrganization(
      id,
      { status: OrganizationStatus.ACTIVE },
      actor,
      ip,
    );
  }

  async assignPlan(
    id: string,
    planCode: string,
    subscriptionEndsOn: string | null | undefined,
    actor: JWTPayload,
    ip?: string,
    options: { billingInterval: string; currency: string; billingMode: "unpaid" | "platform_managed"; forcePlanOverride: boolean } = {
      billingInterval: "monthly", currency: "INR", billingMode: "platform_managed", forcePlanOverride: false,
    },
  ) {
    const plan = await prisma.plan.findUnique({ where: { code: planCode.toUpperCase() } });
    if (!plan) throw new AppError("Plan not found", 404);
    await assertPlanQuota(id, plan);
    const price = await prisma.planPrice.findUnique({ where: { planId_billingInterval_currency: {
      planId: plan.id, billingInterval: options.billingInterval, currency: options.currency,
    } } });
    const { amount, end } = resolveProvisioningTerms({
      plan, price, currency: options.currency, billingInterval: options.billingInterval,
      billingMode: options.billingMode, endsOn: subscriptionEndsOn,
    });
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${id} FOR UPDATE`;
      const org = await tx.organization.findUnique({ where: { id } });
      if (!org) throw new AppError("Organization not found", 404);
      const lockedPlan = await tx.plan.findUniqueOrThrow({ where: { id: plan.id } });
      await assertPlanQuota(id, lockedPlan, tx);
      const open = await tx.organizationBillingOperation.findFirst({ where: { organizationId: id, status: { in: ["creating", "pending", "authorized", "payment_captured", "reconciliation_required"] } } });
      if (open) throw new AppError("Resolve open billing operations before assigning a plan.", 409);
      const current = await tx.organizationSubscription.findFirst({ where: { organizationId: id, status: { notIn: ["created", "failed"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      const pending = await tx.organizationSubscription.findMany({ where: { organizationId: id, status: "created" } });
      const liveRazorpaySubs = await tx.organizationSubscription.findMany({
        where: {
          organizationId: id,
          status: { notIn: ["created", "cancelled", "completed", "expired", "failed"] },
          razorpaySubscriptionId: { startsWith: "sub_" },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      const active = hasSubscriptionAccess(current);
      if (active && !options.forcePlanOverride) throw new AppError("An active subscription exists. Enable Force plan override to replace it.", 409);
      if (pending.length && !options.forcePlanOverride) throw new AppError("A checkout is open. Cancel it or enable Force plan override.", 409);
      if (liveRazorpaySubs.length && !options.forcePlanOverride) throw new AppError("Force plan override is required to cancel the existing mandate.", 409);
      const retiredIds = new Set<string>();
      for (const checkout of pending) {
        if (checkout.razorpaySubscriptionId.startsWith("sub_")) await cancelRazorpayForPlatformOverride(checkout.razorpaySubscriptionId);
        await tx.organizationSubscription.update({ where: { id: checkout.id }, data: {
          status: "cancelled", paymentMethod: "platform_override_retired", checkoutExpiresAt: null,
        } });
        retiredIds.add(checkout.id);
      }
      const subsToCancel = [...liveRazorpaySubs];
      if (current?.razorpaySubscriptionId.startsWith("sub_") &&
          (!["cancelled", "completed", "expired"].includes(current.status) || options.forcePlanOverride) &&
          !subsToCancel.some(s => s.id === current.id)) {
        subsToCancel.push(current);
      }
      for (const sub of subsToCancel) {
        if (retiredIds.has(sub.id)) continue;
        await cancelRazorpayForPlatformOverride(sub.razorpaySubscriptionId);
        await tx.organizationSubscription.update({ where: { id: sub.id }, data: {
          status: "cancelled", paymentMethod: "platform_override_retired", trialEndsAt: null, currentEnd: null, cancelAtCycleEnd: false, lastWebhookAt: new Date(),
        } });
        retiredIds.add(sub.id);
      }
      if (current && !retiredIds.has(current.id)) await tx.organizationSubscription.update({ where: { id: current.id }, data: {
        status: "cancelled", paymentMethod: "platform_override_retired", trialEndsAt: null, currentEnd: null, cancelAtCycleEnd: false, lastWebhookAt: new Date(),
      } });
      const tax = calculateSubscriptionTax({ baseAmount: amount, currency: options.currency, country: org.billingCountry });
      await tx.organizationSubscription.create({ data: {
        organizationId: id, planId: plan.id, razorpaySubscriptionId: `manual_${randomUUID()}`, razorpayPlanId: "platform_managed",
        currency: options.currency, billingInterval: options.billingInterval, price: amount, ...tax,
        status: options.billingMode === "unpaid" ? "unpaid" : "active", currentStart: new Date(),
        currentEnd: options.billingMode === "unpaid" ? null : end, paymentMethod: "platform_managed",
      } });
      await tx.organization.update({ where: { id }, data: { planId: plan.id, isNew: false, subscriptionEndsOn: null } });
        await tx.auditLog.create({ data: {
          action: AuditAction.ORG_UPDATED, entityType: "Organization", entityId: id,
          actorName: actor.name, actorType: ActorType.USER, performedByUserId: actor.id,
          organizationId: id, ipAddress: ip ?? null,
          detail: { planCode, ...options, previousPlanId: current?.planId ?? null, subscriptionEndsOn: end?.toISOString() ?? null },
        } });
    }, { timeout: 45_000, maxWait: 10_000 });
    return this.getOrganization(id);
  }

  async listOperators() {
    return prisma.user.findMany({
      where: {
        role: Role.PLATFORM_SUPER_ADMIN,
        organizationId: null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        isSystemAdmin: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "asc" },
    });
  }

  async createOperator(dto: CreatePlatformOperatorDtoType) {
    const exists = await prisma.user.findFirst({
      where: {
        OR: [{ email: dto.email }, { phone: dto.phone }],
        organizationId: null,
        role: Role.PLATFORM_SUPER_ADMIN,
      },
    });
    if (exists) throw new AppError("Email or phone already in use", 409);

    const passwordHash = await BcryptService.hashPassword(dto.password);
    return prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        passwordHash,
        role: Role.PLATFORM_SUPER_ADMIN,
        isSystemAdmin: dto.isSystemAdmin ?? true,
        isActive: true,
        organizationId: null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        isSystemAdmin: true,
        createdAt: true,
      },
    });
  }

  async updateOperator(
    id: string,
    dto: UpdatePlatformOperatorDtoType,
    actor: JWTPayload,
  ) {
    const existing = await prisma.user.findFirst({
      where: {
        id,
        role: Role.PLATFORM_SUPER_ADMIN,
        organizationId: null,
      },
    });
    if (!existing) throw new AppError("Platform admin not found", 404);

    if (existing.id === actor.id && dto.isActive === false) {
      throw new AppError("Cannot deactivate your own account", 400);
    }

    const passwordHash = dto.password
      ? await BcryptService.hashPassword(dto.password)
      : undefined;

    return prisma.user.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.isSystemAdmin !== undefined && {
          isSystemAdmin: dto.isSystemAdmin,
        }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(passwordHash && { passwordHash }),
        ...(passwordHash || dto.isSystemAdmin !== undefined || dto.isActive === false
          ? { tokenVersion: { increment: 1 } }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        isSystemAdmin: true,
        updatedAt: true,
      },
    });
  }

  async toggleOperator(id: string, actor: JWTPayload) {
    const existing = await prisma.user.findFirst({
      where: {
        id,
        role: Role.PLATFORM_SUPER_ADMIN,
        organizationId: null,
      },
    });
    if (!existing) throw new AppError("Platform admin not found", 404);
    if (existing.id === actor.id) {
      throw new AppError("Cannot deactivate your own account", 400);
    }
    return this.updateOperator(
      id,
      { isActive: !existing.isActive },
      actor,
    );
  }

  async listAuditLogs(query: PlatformAuditQueryDtoType) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();
    const upperSearch = search?.toUpperCase();
    const enumSearchToken = upperSearch?.replace(/\s+/g, "_");

    const matchingActions = enumSearchToken
      ? Object.values(AuditAction).filter((value) =>
          value.includes(enumSearchToken),
        )
      : [];

    let actionFilter: AuditAction | undefined;
    if (query.action) {
      const token = String(query.action).trim().toUpperCase().replace(/\s+/g, "_");
      if (Object.values(AuditAction).includes(token as AuditAction)) {
        actionFilter = token as AuditAction;
      } else {
        const fuzzy = Object.values(AuditAction).filter((v) => v.includes(token));
        if (fuzzy.length === 1) actionFilter = fuzzy[0] as AuditAction;
      }
    }

    const where: Prisma.AuditLogWhereInput = {
      AND: [
        query.organizationId
          ? { organizationId: query.organizationId }
          : undefined,
        search
          ? {
              OR: [
                { actorName: { contains: search, mode: "insensitive" } },
                { entityType: { contains: search, mode: "insensitive" } },
                { entityId: { contains: search, mode: "insensitive" } },
                { ipAddress: { contains: search, mode: "insensitive" } },
                ...(upperSearch &&
                Object.values(AuditAction).includes(upperSearch as AuditAction)
                  ? [{ action: { equals: upperSearch as AuditAction } }]
                  : []),
                ...(matchingActions.length > 0
                  ? [{ action: { in: matchingActions } }]
                  : []),
                {
                  organization: {
                    is: {
                      OR: [
                        { name: { contains: search, mode: "insensitive" } },
                        { slug: { contains: search, mode: "insensitive" } },
                      ],
                    },
                  },
                },
              ],
            }
          : undefined,
        actionFilter ? { action: actionFilter } : undefined,
        query.entityType
          ? { entityType: { contains: query.entityType, mode: "insensitive" } }
          : undefined,
        query.actorType ? { actorType: query.actorType } : undefined,
        query.fromDate
          ? { createdAt: { gte: new Date(query.fromDate) } }
          : undefined,
        query.toDate
          ? { createdAt: { lte: new Date(query.toDate) } }
          : undefined,
      ].filter(Boolean) as Prisma.AuditLogWhereInput[],
    };

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          performedByUser: {
            select: { id: true, name: true, email: true },
          },
          organization: {
            select: { id: true, name: true, slug: true },
          },
          ticket: { select: { id: true, ticketNo: true } },
        },
      }),
    ]);

    return {
      data: rows,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getAuditLog(id: string) {
    const row = await prisma.auditLog.findUnique({
      where: { id },
      include: {
        performedByUser: {
          select: { id: true, name: true, email: true },
        },
        organization: {
          select: { id: true, name: true, slug: true },
        },
        ticket: { select: { id: true, ticketNo: true } },
      },
    });
    if (!row) throw new AppError("Audit log not found", 404);
    return row;
  }
}

export default new PlatformService();
