import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import type { Plan, Prisma } from "@prisma/client.ts";

export type QuotaViolation = { resource: string; used: number; limit: number; unit?: string };

export class PlanQuotaError extends AppError {
  constructor(public readonly violations: QuotaViolation[]) {
    super("The selected plan is below your current usage. Reduce the listed resources before switching.", 409);
  }
}

export async function assertPlanQuota(organizationId: string, plan: Pick<Plan, "maxAgents" | "maxOrgAdmins" | "maxBranches" | "maxContacts" | "storageMb" | "maxTicketsMonth">, db: Pick<Prisma.TransactionClient, "organization" | "user" | "branch" | "customer"> = prisma) {
  const [org, agents, admins, branches, contacts] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { storageUsedBytes: true, ticketCountMonth: true, monthKey: true } }),
    db.user.count({ where: { organizationId, role: "EMPLOYEE", isActive: true } }),
    db.user.count({ where: { organizationId, role: "ORG_ADMIN", isActive: true } }),
    db.branch.count({ where: { organizationId, isActive: true } }),
    db.customer.count({ where: { organizationId, isActive: true } }),
  ]);
  if (!org) throw new AppError("Organization not found", 404);
  const now = new Date();
  const monthKey = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
  const usage: QuotaViolation[] = [];
  const check = (resource: string, used: number, limit: number | null | undefined, unit?: string) => {
    if (limit != null && used > limit) usage.push({ resource, used, limit, ...(unit ? { unit } : {}) });
  };
  check("Users", agents, plan.maxAgents);
  check("Organization admins", admins, plan.maxOrgAdmins);
  check("Branches", branches, plan.maxBranches);
  check("Customers", contacts, plan.maxContacts);
  check("Tickets this month", org.monthKey === monthKey ? org.ticketCountMonth : 0, plan.maxTicketsMonth);
  check("Storage", Number(org.storageUsedBytes) / 1048576, plan.storageMb, "MB");
  if (usage.length) throw new PlanQuotaError(usage);
}
