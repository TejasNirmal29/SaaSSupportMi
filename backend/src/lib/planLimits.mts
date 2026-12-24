import { AppError } from "@/middlewares/error.middleware.mts";
import { prisma } from "@/lib/prisma.mts";
import type { Plan, Organization, Prisma } from "@prisma/client.ts";

export type OrgWithPlan = Organization & { plan: Plan };
type PlanLimitDb = Prisma.TransactionClient | typeof prisma;

export type PlanFeatureKey =
  | "reports"
  | "sla"
  | "mfa"
  | "auditLogs"
  | "emailNotifications"
  | "rbac"
  | "assignAgents"
  | "ticketing"
  | "multiBranch"
  | "liveChat";

export type PlanUsageSnapshot = {
  plan: {
    code: string;
    name: string;
    description: string | null;
    supportTier: string | null;
    limits: {
      maxAgents: number | null;
      maxOrgAdmins: number | null;
      maxTicketsMonth: number | null;
      maxContacts: number | null;
      storageMb: number | null;
    };
    features: Record<PlanFeatureKey, boolean>;
  };
  usage: {
    agents: number;
    orgAdmins: number;
    contacts: number;
    ticketsThisMonth: number;
    storageUsedMb: number;
    storageUsedBytes: string;
  };
  remaining: {
    agents: number | null;
    orgAdmins: number | null;
    contacts: number | null;
    ticketsThisMonth: number | null;
    storageMb: number | null;
  };
};

const BYTES_PER_MB = 1024n * 1024n;

export async function loadOrgWithPlan(
  organizationId: string,
  db: PlanLimitDb = prisma,
): Promise<OrgWithPlan> {
  const org = await db.organization.findUnique({
    where: { id: organizationId },
    include: { plan: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  if (org.status === "SUSPENDED")
    throw new AppError("Organization is suspended", 403);
  return org;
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
    multiBranch: plan.featureMultiBranch,
    liveChat: plan.featureLiveChat,
  };
}

function currentMonthKey(): number {
  const now = new Date();
  return now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
}

/** Roll the ticket counter when the UTC calendar month changes. */
export async function ensureTicketMonth(
  org: Organization,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Organization> {
  const monthKey = currentMonthKey();
  if (org.monthKey === monthKey) return org;
  return tx.organization.update({
    where: { id: org.id },
    data: { monthKey, ticketCountMonth: 0 },
  });
}

export async function assertCanAddAgent(
  organizationId: string,
  additional = 1,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  if (tx) {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
  }
  const db = tx ?? prisma;
  const org = await loadOrgWithPlan(organizationId, db);
  if (org.plan.maxAgents == null) return;
  const count = await db.user.count({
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
  tx?: Prisma.TransactionClient,
): Promise<void> {
  if (tx) {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
  }
  const db = tx ?? prisma;
  const org = await loadOrgWithPlan(organizationId, db);
  if (org.plan.maxOrgAdmins == null) return;
  const count = await db.user.count({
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
 * Atomically reserve one ticket slot under the plan monthly cap.
 * Call inside the same DB transaction as ticket insert.
 */
export async function reserveTicketSlot(
  organizationId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  // Read the plan only after the same lock used by plan activation.
  await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
  const monthKey = currentMonthKey();
  await tx.organization.updateMany({
    where: { id: organizationId, monthKey: { not: monthKey } },
    data: { monthKey, ticketCountMonth: 0 },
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

  if (org.plan.maxTicketsMonth == null) {
    await tx.organization.update({
      where: { id: organizationId },
      data: { ticketCountMonth: { increment: 1 } },
    });
    return;
  }

  const updated = await tx.organization.updateMany({
    where: {
      id: organizationId,
      ticketCountMonth: { lt: org.plan.maxTicketsMonth },
    },
    data: { ticketCountMonth: { increment: 1 } },
  });

  if (updated.count === 0) {
    throw new AppError(
      `${org.plan.name} plan allows ${org.plan.maxTicketsMonth} tickets/month. Upgrade for more.`,
      403,
    );
  }
}

export async function assertCanAddContact(
  organizationId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  if (tx) {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
  }
  const db = tx ?? prisma;
  const org = await loadOrgWithPlan(organizationId, db);
  if (org.plan.maxContacts == null) return;
  const count = await db.customer.count({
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
  const delta = BigInt(additionalBytes);
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
    const org = await loadOrgWithPlan(organizationId, tx);
    if (org.plan.storageMb == null) {
      await tx.organization.update({
        where: { id: organizationId }, data: { storageUsedBytes: { increment: delta } },
      });
      return;
    }
    const max = BigInt(org.plan.storageMb) * BYTES_PER_MB;
    const updated = await tx.$executeRaw`
      UPDATE "organizations"
      SET "storageUsedBytes" = "storageUsedBytes" + ${delta}
      WHERE "id" = ${organizationId}
        AND "storageUsedBytes" + ${delta} <= ${max}
    `;
    if (Number(updated) === 0) {
      throw new AppError(`Storage quota exceeded (${org.plan.storageMb} MB on ${org.plan.name}).`, 403);
    }
  });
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
  await ensureTicketMonth(org);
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
  const ticketsThisMonth = fresh.ticketCountMonth;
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
        maxTicketsMonth: plan.maxTicketsMonth,
        maxContacts: plan.maxContacts,
        storageMb: plan.storageMb,
      },
      features: planFeatures(plan),
    },
    usage: {
      agents,
      orgAdmins,
      contacts,
      ticketsThisMonth,
      storageUsedMb,
      storageUsedBytes: fresh.storageUsedBytes.toString(),
    },
    remaining: {
      agents: remainingOf(plan.maxAgents, agents),
      orgAdmins: remainingOf(plan.maxOrgAdmins, orgAdmins),
      contacts: remainingOf(plan.maxContacts, contacts),
      ticketsThisMonth: remainingOf(plan.maxTicketsMonth, ticketsThisMonth),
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
