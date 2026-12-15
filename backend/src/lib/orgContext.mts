import { prisma } from "@/lib/prisma.mts";
import type { PlanFeatures } from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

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
    where: { organizationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { status: true, trialEndsAt: true, currentEnd: true },
    }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { createdAt: true, isNew: true, subscriptionEndsOn: true, plan: { select: { code: true, trialDays: true } } },
    }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);
  if (organization.subscriptionEndsOn) {
    if (organization.subscriptionEndsOn <= new Date()) throw new AppError("Your customized subscription period has ended. Contact administrator to renew.", 403);
    return;
  }
  if (!subscription || ["created", "failed"].includes(subscription.status)) {
    const basicTrialEnded = organization.isNew && organization.plan.code === "BASIC" &&
      organization.plan.trialDays > 0 &&
      organization.createdAt.getTime() + organization.plan.trialDays * 86_400_000 <= Date.now();
    if (basicTrialEnded) {
      throw new AppError("Your Basic free trial has ended. Open Billing to start a paid subscription.", 403);
    }
    return;
  }

  const now = new Date();
  if (subscription.trialEndsAt && subscription.trialEndsAt > now) return;
  if (subscription.currentEnd && subscription.currentEnd > now) return;
  if (subscription.status === "active" && !subscription.currentEnd && !subscription.trialEndsAt) return;

  throw new AppError("Your subscription period has ended. Open Billing to renew your SupportMi plan.", 403);
}
