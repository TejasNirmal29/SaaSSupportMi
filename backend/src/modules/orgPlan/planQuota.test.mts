import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  organization: { findUnique: vi.fn() },
  user: { count: vi.fn() },
  branch: { count: vi.fn() },
  customer: { count: vi.fn() },
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db }));
import { assertPlanQuota, PlanQuotaError } from "./planQuota.mts";

const plan = { maxAgents: 5, maxOrgAdmins: 2, maxBranches: 1, maxContacts: 10, storageMb: 100, maxTicketsMonth: 50 };
beforeEach(() => {
  vi.resetAllMocks();
  const now = new Date();
  db.organization.findUnique.mockResolvedValue({
    storageUsedBytes: 1048576n * 101n, ticketCountMonth: 51,
    monthKey: now.getUTCFullYear() * 100 + now.getUTCMonth() + 1,
  });
  db.user.count.mockResolvedValueOnce(6).mockResolvedValueOnce(3);
  db.branch.count.mockResolvedValue(2);
  db.customer.count.mockResolvedValue(11);
});
describe("plan quota preflight", () => {
  it("accepts exact limits and unlimited limits", async () => {
    await expect(assertPlanQuota("org-a", {
      maxAgents: 6, maxOrgAdmins: 3, maxBranches: 2, maxContacts: 11,
      maxTicketsMonth: 51, storageMb: 101,
    })).resolves.toBeUndefined();
    db.user.count.mockResolvedValue(1000);
    await expect(assertPlanQuota("org-a", {
      maxAgents: null, maxOrgAdmins: null, maxBranches: null, maxContacts: null,
      maxTicketsMonth: null, storageMb: null,
    })).resolves.toBeUndefined();
  });
  it("uses the supplied transaction for all quota reads", async () => {
    const tx = {
      organization: { findUnique: vi.fn().mockResolvedValue({ storageUsedBytes: 0n, ticketCountMonth: 0, monthKey: 0 }) },
      user: { count: vi.fn().mockResolvedValue(0) },
      branch: { count: vi.fn().mockResolvedValue(0) },
      customer: { count: vi.fn().mockResolvedValue(0) },
    };
    await expect(assertPlanQuota("org-a", plan, tx as any)).resolves.toBeUndefined();
    expect(tx.user.count).toHaveBeenCalledTimes(2);
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });
  it("reports each exceeded resource without changing data", async () => {
    const error = await assertPlanQuota("org-a", plan).catch(e => e);
    expect(error).toBeInstanceOf(PlanQuotaError);
    expect(error.violations.map((v: { resource: string }) => v.resource))
      .toEqual(["Users", "Organization admins", "Branches", "Customers", "Tickets this month", "Storage"]);
    expect(db.branch.count).toHaveBeenCalledWith({ where: { organizationId: "org-a", isActive: true } });
  });
  it("treats an unset branch limit as unlimited and ignores last month's ticket count", async () => {
    db.organization.findUnique.mockResolvedValue({ storageUsedBytes: 0n, ticketCountMonth: 100, monthKey: 200001 });
    await expect(assertPlanQuota("org-a", { ...plan, maxAgents: 6, maxOrgAdmins: 3, maxBranches: null, maxContacts: 11 }))
      .resolves.toBeUndefined();
  });
});
