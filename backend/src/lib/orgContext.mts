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
    },
  };
}
