import { prisma } from "@/lib/prisma.mts";
import type { PlanFeatures } from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { hasSubscriptionAccess } from "@/lib/subscriptionAccess.mts";

export class SubscriptionAccessError extends AppError {
  readonly billingOnly = true;
  constructor(message: string) { super(message, 403); }
}

export async function resolveOrgPlanContext(organizationId: string | null): Promise<{
  organizationId: string | null;
  planCode: string | null;
  features: PlanFeatures | null;
}> {
  if (!organizationId) {
    return { organizationId: null, planCode: null, features: null };
  }

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    include: { plan: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  if (org.status === "SUSPENDED") {
    throw new AppError("Organization is suspended. Contact support.", 403);
  }

  return {
    organizationId: org.id,
    planCode: org.plan.code,
    features: {
      ticketing: org.plan.featureTicketing,
      assignAgents: org.plan.featureAssignAgents,
      emailNotifications: org.plan.featureEmailNotifications,
      auditLogs: org.plan.featureAuditLogs,
      rbac: org.plan.featureRbac,
      reports: org.plan.featureReports,
      sla: org.plan.featureSla,
      mfa: org.plan.featureMfa,
      multiBranch: org.plan.featureMultiBranch,
      liveChat: org.plan.featureLiveChat,
    },
  };
}

/** Existing platform-provisioned organizations without billing rows remain
 * usable. Once an organization has a Razorpay subscription, access follows its
 * paid period or one-time trial window. */
export async function assertOrganizationSubscriptionAccess(organizationId: string): Promise<void> {
  const [subscription, organization] = await Promise.all([
    prisma.organizationSubscription.findFirst({
    where: { organizationId, status: { notIn: ["created", "failed"] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { status: true, trialEndsAt: true, currentEnd: true, paymentMethod: true },
    }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { createdAt: true, isNew: true, subscriptionEndsOn: true, plan: { select: { code: true, trialDays: true } } },
    }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);
  if (organization.subscriptionEndsOn) {
    if (organization.subscriptionEndsOn <= new Date()) throw new SubscriptionAccessError("Your customized subscription period has ended. Open Billing to renew.");
    return;
  }
  if (!subscription) {
    const basicTrialEnded = organization.isNew && organization.plan.code === "BASIC" &&
      organization.createdAt.getTime() + (organization.plan.trialDays || 30) * 86_400_000 <= Date.now();
    if (basicTrialEnded) {
      throw new SubscriptionAccessError("Your Basic free trial has ended. Open Billing to start a paid subscription.");
    }
    return;
  }

  if (hasSubscriptionAccess(subscription)) return;

  if (subscription.status === "unpaid") {
    throw new SubscriptionAccessError("Payment is required to activate your SupportMi plan. Open Billing to subscribe.");
  }

  throw new SubscriptionAccessError("Your subscription period has ended. Open Billing to renew your SupportMi plan.");
}

export async function isOrganizationBillingOnly(organizationId: string): Promise<boolean> {
  try {
    await assertOrganizationSubscriptionAccess(organizationId);
    return false;
  } catch (error) {
    if (error instanceof SubscriptionAccessError) return true;
    throw error;
  }
}
