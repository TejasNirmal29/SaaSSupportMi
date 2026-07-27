import { AppError } from "@/middlewares/error.middleware.mts";
import { prisma } from "@/lib/prisma.mts";
import type { Plan, Organization, Prisma } from "@prisma/client.ts";

export type OrgWithPlan = Organization & { plan: Plan };

export type PlanFeatureKey =
  | "reports"
  | "sla"
  | "mfa"
  | "auditLogs"
  | "emailNotifications"
  | "rbac"
  | "assignAgents"
  | "ticketing";

export type PlanUsageSnapshot = {
  plan: {
    code: string;
    name: string;
    description: string | null;
    supportTier: string | null;
    limits: {
      maxAgents: number | null;
      maxOrgAdmins: number | null;
      maxTicketsYear: number | null;
      maxContacts: number | null;
      storageMb: number | null;
    };
    features: Record<PlanFeatureKey, boolean>;
  };
  usage: {
    agents: number;
    orgAdmins: number;
    contacts: number;
    ticketsThisYear: number;
    storageUsedMb: number;
    storageUsedBytes: string;
  };
  remaining: {
    agents: number | null;
    orgAdmins: number | null;
    contacts: number | null;
    ticketsThisYear: number | null;
    storageMb: number | null;
  };
};

const BYTES_PER_MB = 1024n * 1024n;

export async function loadOrgWithPlan(
  organizationId: string,
): Promise<OrgWithPlan> {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    include: { plan: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  if (org.status === "SUSPENDED")
    throw new AppError("Organization is suspended", 403);
  return org;
}

function currentYear(): number {
  return new Date().getFullYear();
}

function remainingOf(limit: number | null, used: number): number | null {
  if (limit == null) return null;
  return Math.max(0, limit - used);
}

function planFeatures(plan: Plan): Record<PlanFeatureKey, boolean> {
  return {
    ticketing: plan.featureTicketing,
    assignAgents: plan.featureAssignAgents,
    emailNotifications: plan.featureEmailNotifications,
    auditLogs: plan.featureAuditLogs,
    rbac: plan.featureRbac,
    reports: plan.featureReports,
    sla: plan.featureSla,
    mfa: plan.featureMfa,
  };
}

/** Roll ticket counter if calendar year changed (atomic per org). */
export async function ensureTicketYear(
  org: Organization,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Organization> {
  const y = currentYear();
  if (org.yearKey === y) return org;
  return tx.organization.update({
    where: { id: org.id },
    data: { yearKey: y, ticketCountYear: 0 },
  });
}

export async function assertCanAddAgent(
  organizationId: string,
  additional = 1,
): Promise<void> {
  const org = await loadOrgWithPlan(organizationId);
  if (org.plan.maxAgents == null) return;
  const count = await prisma.user.count({
    where: { organizationId, role: "EMPLOYEE", isActive: true },
  });
  if (count + additional > org.plan.maxAgents) {
    throw new AppError(
      `${org.plan.name} plan allows ${org.plan.maxAgents} users. Upgrade to add more.`,
      403,
    );
  }
}

export async function assertCanAddOrgAdmin(
  organizationId: string,
): Promise<void> {
  const org = await loadOrgWithPlan(organizationId);
  if (org.plan.maxOrgAdmins == null) return;
  const count = await prisma.user.count({
    where: {
      organizationId,
      role: "ORG_ADMIN",
      isActive: true,
    },
  });
  if (count >= org.plan.maxOrgAdmins) {
    throw new AppError(
      `${org.plan.name} plan allows ${org.plan.maxOrgAdmins} org admins. Upgrade to add more.`,
      403,
    );
  }
}

/**
 * Atomically reserve one ticket slot under the plan yearly cap.
 * Call inside the same DB transaction as ticket insert.
 */
export async function reserveTicketSlot(
  organizationId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const y = currentYear();
  await tx.organization.updateMany({
    where: { id: organizationId, yearKey: { not: y } },
    data: { yearKey: y, ticketCountYear: 0 },
  });

  const org = await tx.organization.findUnique({
    where: { id: organizationId },
    include: { plan: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  if (org.status === "SUSPENDED")
    throw new AppError("Organization is suspended", 403);
  if (!org.plan.featureTicketing) {
    throw new AppError(
      `Ticketing is not included in the ${org.plan.name} plan.`,
      403,
    );
  }

  if (org.plan.maxTicketsYear == null) {
    await tx.organization.update({
      where: { id: organizationId },
      data: { ticketCountYear: { increment: 1 } },
    });
    return;
  }

  const updated = await tx.organization.updateMany({
    where: {
      id: organizationId,
      ticketCountYear: { lt: org.plan.maxTicketsYear },
    },
    data: { ticketCountYear: { increment: 1 } },
  });

  if (updated.count === 0) {
    throw new AppError(
      `${org.plan.name} plan allows ${org.plan.maxTicketsYear} tickets/year. Upgrade for more.`,
      403,
    );
  }
}

export async function assertCanAddContact(
  organizationId: string,
): Promise<void> {
  const org = await loadOrgWithPlan(organizationId);
  if (org.plan.maxContacts == null) return;
  const count = await prisma.customer.count({
    where: { organizationId, isActive: true },
  });
  if (count >= org.plan.maxContacts) {
    throw new AppError(
      `${org.plan.name} plan allows ${org.plan.maxContacts} customers. Upgrade to add more.`,
      403,
    );
  }
}

export async function assertFeature(
  organizationId: string,
  feature: PlanFeatureKey,
): Promise<void> {
  const org = await loadOrgWithPlan(organizationId);
  const map = planFeatures(org.plan);
  if (!map[feature]) {
    throw new AppError(
      `${feature} is not included in the ${org.plan.name} plan. Upgrade your plan.`,
      403,
    );
  }
}

/** Returns true when the plan includes the feature (no throw). */
export async function hasFeature(
  organizationId: string,
  feature: PlanFeatureKey,
): Promise<boolean> {
  const org = await loadOrgWithPlan(organizationId);
  return planFeatures(org.plan)[feature];
}

/**
 * Atomically reserve storage bytes against the plan quota.
 * Unlimited plans (storageMb null) just increment.
 */
export async function reserveStorageBytes(
  organizationId: string,
  additionalBytes: number,
): Promise<void> {
  if (additionalBytes <= 0) return;
  const org = await loadOrgWithPlan(organizationId);
  const delta = BigInt(additionalBytes);

  if (org.plan.storageMb == null) {
    await prisma.organization.update({
      where: { id: organizationId },
      data: { storageUsedBytes: { increment: delta } },
    });
    return;
  }

  const max = BigInt(org.plan.storageMb) * BYTES_PER_MB;
  const updated = await prisma.$executeRaw`
    UPDATE "organizations"
    SET "storageUsedBytes" = "storageUsedBytes" + ${delta}
    WHERE "id" = ${organizationId}
      AND "storageUsedBytes" + ${delta} <= ${max}
  `;

  if (Number(updated) === 0) {
    throw new AppError(
      `Storage quota exceeded (${org.plan.storageMb} MB on ${org.plan.name}).`,
      403,
    );
  }
}

export async function decrementStorageUsed(
  organizationId: string,
  bytes: number,
): Promise<void> {
  if (bytes <= 0) return;
  const delta = BigInt(bytes);
  await prisma.$executeRaw`
    UPDATE "organizations"
    SET "storageUsedBytes" = GREATEST(0::bigint, "storageUsedBytes" - ${delta})
    WHERE "id" = ${organizationId}
  `;
}

export function bytesToStorageMb(bytes: bigint | number): number {
  const b = typeof bytes === "bigint" ? bytes : BigInt(bytes);
  return Number(b / BYTES_PER_MB);
}

export async function getPlanUsage(
  organizationId: string,
): Promise<PlanUsageSnapshot> {
  const org = await loadOrgWithPlan(organizationId);
  await ensureTicketYear(org);
  const fresh = await loadOrgWithPlan(organizationId);

  const [agents, orgAdmins, contacts] = await Promise.all([
    prisma.user.count({
      where: { organizationId, role: "EMPLOYEE", isActive: true },
    }),
    prisma.user.count({
      where: { organizationId, role: "ORG_ADMIN", isActive: true },
    }),
    prisma.customer.count({
      where: { organizationId, isActive: true },
    }),
  ]);

  const storageUsedMb = bytesToStorageMb(fresh.storageUsedBytes);
  const ticketsThisYear = fresh.ticketCountYear;
  const { plan } = fresh;

  return {
    plan: {
      code: plan.code,
      name: plan.name,
      description: plan.description,
      supportTier: plan.supportTier,
      limits: {
        maxAgents: plan.maxAgents,
        maxOrgAdmins: plan.maxOrgAdmins,
        maxTicketsYear: plan.maxTicketsYear,
        maxContacts: plan.maxContacts,
        storageMb: plan.storageMb,
      },
      features: planFeatures(plan),
    },
    usage: {
      agents,
      orgAdmins,
      contacts,
      ticketsThisYear,
      storageUsedMb,
      storageUsedBytes: fresh.storageUsedBytes.toString(),
    },
    remaining: {
      agents: remainingOf(plan.maxAgents, agents),
      orgAdmins: remainingOf(plan.maxOrgAdmins, orgAdmins),
      contacts: remainingOf(plan.maxContacts, contacts),
      ticketsThisYear: remainingOf(plan.maxTicketsYear, ticketsThisYear),
      storageMb: remainingOf(plan.storageMb, storageUsedMb),
    },
  };
}

export function requireOrganizationId(
  organizationId: string | null | undefined,
): string {
  if (!organizationId)
    throw new AppError("Organization context required", 403);
  return organizationId;
}
