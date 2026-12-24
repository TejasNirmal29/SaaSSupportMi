import { z } from "zod";
import { OrganizationStatus, ActorType } from "@prisma/client.ts";

const planCodeSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(
    /^[A-Z][A-Z0-9_]*$/,
    "Code must be UPPER_SNAKE (e.g. BASIC, PRO_PLUS)",
  )
  .trim();

const supportTierSchema = z
  .enum(["48h", "24h", "8x5", "custom"])
  .optional()
  .nullable();

export const PlanPricePreviewDto = z.object({
  planCode: planCodeSchema,
  billingInterval: z.enum(["monthly", "yearly"]),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]).default("INR"),
  country: z.string().trim().max(60).default("IN"),
});

export const CreateOrganizationDto = z.object({
  name: z.string().min(2).max(120).trim(),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .trim(),
  planCode: planCodeSchema,
  status: z
    .nativeEnum(OrganizationStatus)
    .optional()
    .default(OrganizationStatus.ACTIVE),
  adminName: z.string().min(2).max(100).trim(),
  adminEmail: z.email().toLowerCase().trim(),
  adminPhone: z
    .string()
    .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile"),
  adminPassword: z.string().min(8).max(72),
  subscriptionEndsOn: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/))
    .nullable()
    .optional(),
  billingCountry: z.string().trim().toUpperCase().optional(),
  billingInterval: z.enum(["monthly", "yearly"]).default("monthly"),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]).default("INR"),
  billingMode: z.enum(["unpaid", "platform_managed"]).optional(),
  billingState: z.string().trim().nullable().optional(),
  gstin: z.string().trim().nullable().optional(),
});
export type CreateOrganizationDtoType = z.infer<typeof CreateOrganizationDto>;

export const UpdateOrganizationDto = z
  .object({
    name: z.string().min(2).max(120).trim().optional(),
    status: z.nativeEnum(OrganizationStatus).optional(),
    planCode: planCodeSchema.optional(),
    subscriptionEndsOn: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/))
      .nullable()
      .optional(),
    billingCountry: z.string().trim().optional(),
    billingState: z.string().trim().nullable().optional(),
    gstin: z.string().trim().nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field required",
  });
export type UpdateOrganizationDtoType = z.infer<typeof UpdateOrganizationDto>;

export const IdParamDto = z.object({ id: z.string().cuid() });

const planFeatureFields = {
  featureTicketing: z.boolean().optional(),
  featureAssignAgents: z.boolean().optional(),
  featureEmailNotifications: z.boolean().optional(),
  featureAuditLogs: z.boolean().optional(),
  featureRbac: z.boolean().optional(),
  featureReports: z.boolean().optional(),
  featureSla: z.boolean().optional(),
  featureMfa: z.boolean().optional(),
  featureMultiBranch: z.boolean().optional(),
  featureLiveChat: z.boolean().optional(),
};

const planLimitFields = {
  maxAgents: z.number().int().positive().nullable().optional(),
  maxOrgAdmins: z.number().int().positive().nullable().optional(),
  maxBranches: z.number().int().positive().nullable().optional(),
  maxTicketsMonth: z.number().int().positive().nullable().optional(),
  maxContacts: z.number().int().positive().nullable().optional(),
  storageMb: z.number().int().positive().nullable().optional(),
  monthlyPriceInr: z.number().int().min(0).max(42949672).optional(),
  trialDays: z.number().int().min(0).max(365).optional(),
  isActive: z.boolean().optional(),
  isPublic: z.boolean().optional(),
  description: z.string().max(500).trim().optional().nullable(),
  supportTier: supportTierSchema,
  sortOrder: z.number().int().min(0).optional(),
};

const planPriceMappings = z.array(z.object({
  billingInterval: z.enum(["monthly", "yearly"]),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]),
  amount: z.number().min(0).max(100000000).nullable(),
  razorpayPlanId: z.string().regex(/^plan_[A-Za-z0-9]+$/, "Enter a Razorpay plan ID such as plan_...").max(100).nullable().optional(),
})).max(10).optional();

export const CreatePlanDto = z.object({
  code: planCodeSchema,
  name: z.string().min(2).max(80).trim(),
  ...planLimitFields,
  ...planFeatureFields,
  priceMappings: planPriceMappings,
  featureTicketing: z.boolean().optional().default(true),
  featureAssignAgents: z.boolean().optional().default(true),
  featureEmailNotifications: z.boolean().optional().default(true),
  featureAuditLogs: z.boolean().optional().default(true),
  featureRbac: z.boolean().optional().default(true),
  featureReports: z.boolean().optional().default(false),
  featureSla: z.boolean().optional().default(false),
  featureMfa: z.boolean().optional().default(false),
  featureMultiBranch: z.boolean().optional().default(true),
  featureLiveChat: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).optional().default(0),
});
export type CreatePlanDtoType = z.infer<typeof CreatePlanDto>;

export const UpdatePlanDto = z
  .object({
    name: z.string().min(2).max(80).trim().optional(),
    ...planLimitFields,
    ...planFeatureFields,
    priceMappings: planPriceMappings,
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field required",
  });
export type UpdatePlanDtoType = z.infer<typeof UpdatePlanDto>;

export const PlanCodeParamDto = z.object({
  code: planCodeSchema,
});

export const AssignPlanDto = z.object({
  planCode: planCodeSchema,
  billingInterval: z.enum(["monthly", "yearly"]).default("monthly"),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]).default("INR"),
  billingMode: z.enum(["unpaid", "platform_managed"]).default("platform_managed"),
  forcePlanOverride: z.boolean().default(false),
  subscriptionEndsOn: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/))
    .nullable()
    .optional(),
});

export const EnterpriseQuoteStatusDto = z.object({
  status: z.enum(["new", "contacted", "quoted", "closed"]),
});

export const CreateEnterprisePlanOfferDto = z.object({
  idempotencyKey: z.uuid(),
  organizationId: z.string().cuid(),
  // Reuse the entitlements of a previously configured private Enterprise plan.
  // Each organization still receives a distinct OrganizationPlanOffer row.
  reusePlanId: z.string().cuid().optional(),
  name: z.string().min(2).max(80).trim(),
  description: z.string().max(500).trim().optional().nullable(),
  amount: z.number().positive().max(100000000),
  monthlyBaseAmount: z.number().positive().max(100000000).optional(),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]),
  billingInterval: z.enum(["monthly", "yearly"]),
  maxAgents: z.number().int().positive().nullable().optional(),
  maxOrgAdmins: z.number().int().positive().nullable().optional(),
  maxTicketsMonth: z.number().int().positive().nullable().optional(),
  maxContacts: z.number().int().positive().nullable().optional(),
  storageMb: z.number().int().positive().nullable().optional(),
  supportTier: supportTierSchema,
  featureTicketing: z.boolean().optional(),
  featureAssignAgents: z.boolean().optional(),
  featureEmailNotifications: z.boolean().optional(),
  featureAuditLogs: z.boolean().optional(),
  featureRbac: z.boolean().optional(),
  featureReports: z.boolean().optional(),
  featureSla: z.boolean().optional(),
  featureMfa: z.boolean().optional(),
  featureMultiBranch: z.boolean().optional(),
  featureLiveChat: z.boolean().optional(),
  expiresAt: z.iso.datetime().refine((value) => new Date(value).getTime() > Date.now(), "Offer expiry must be in the future."),
  terms: z.string().max(2000).trim().optional().nullable(),
});
export type CreateEnterprisePlanOfferDtoType = z.infer<typeof CreateEnterprisePlanOfferDto>;

export const UpdateEnterprisePlanOfferDto = CreateEnterprisePlanOfferDto.omit({ idempotencyKey: true, reusePlanId: true });
export type UpdateEnterprisePlanOfferDtoType = z.infer<typeof UpdateEnterprisePlanOfferDto>;

export const CreatePlatformOperatorDto = z.object({
  name: z.string().min(2).max(100).trim(),
  email: z.email().toLowerCase().trim(),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile"),
  password: z.string().min(8).max(72),
  isSystemAdmin: z.boolean().optional().default(true),
});
export type CreatePlatformOperatorDtoType = z.infer<
  typeof CreatePlatformOperatorDto
>;

export const UpdatePlatformOperatorDto = z
  .object({
    name: z.string().min(2).max(100).trim().optional(),
    phone: z
      .string()
      .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile")
      .optional(),
    password: z.string().min(8).max(72).optional(),
    isSystemAdmin: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field required",
  });
export type UpdatePlatformOperatorDtoType = z.infer<
  typeof UpdatePlatformOperatorDto
>;

export const PlatformAuditQueryDto = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
  search: z.string().trim().optional(),
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  actorType: z.nativeEnum(ActorType).optional(),
  organizationId: z.string().cuid().optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});
export type PlatformAuditQueryDtoType = z.infer<typeof PlatformAuditQueryDto>;
