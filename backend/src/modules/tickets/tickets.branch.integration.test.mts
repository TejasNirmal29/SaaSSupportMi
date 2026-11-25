import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { assertTestDatabase, requireTestDatabaseUrl } from "@/lib/test-safety-guard.mts";

const TEST_DB_URL = requireTestDatabaseUrl();

describe("Tickets branchId Schema & Constraint Verification", () => {
  let pool: pg.Pool;
  let prisma: PrismaClient;

  const testOrgId = `org_branch_test_${crypto.randomUUID()}`;
  const branchHqId = `branch_hq_${crypto.randomUUID()}`;
  const branchSecondId = `branch_second_${crypto.randomUUID()}`;
  const userId = `user_branch_${crypto.randomUUID()}`;

  beforeAll(async () => {
    assertTestDatabase(TEST_DB_URL);
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool as any) });
    await prisma.$connect();

    // Clean up
    await prisma.ticket.deleteMany({ where: { organizationId: testOrgId } });
    await prisma.branchMembership.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { organizationId: testOrgId } });
    await prisma.branch.deleteMany({ where: { organizationId: testOrgId } });
    await prisma.organization.deleteMany({ where: { id: testOrgId } });

    const plan = await prisma.plan.findFirst({ where: { code: "ENTERPRISE" } });

    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Branch Test Org",
        slug: `branch-test-${testOrgId}`,
        planId: plan!.id,
        monthKey: 202611,
      },
    });

    await prisma.branch.create({
      data: {
        id: branchHqId,
        name: "Headquarters",
        code: "HQ",
        organizationId: testOrgId,
        isActive: true,
      },
    });

    await prisma.branch.create({
      data: {
        id: branchSecondId,
        name: "Branch Secondary",
        code: "SEC",
        organizationId: testOrgId,
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        id: userId,
        email: "branchtester@test.com",
        name: "Branch Tester",
        role: "ORG_ADMIN",
        organizationId: testOrgId,
        passwordHash: "hash",
        phone: "9876543209",
        branchId: branchHqId,
      },
    });

    await prisma.branchMembership.create({
      data: {
        userId,
        branchId: branchHqId,
        isPrimary: true,
      },
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.ticket.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.branchMembership.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.branch.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.organization.deleteMany({ where: { id: testOrgId } });
      await prisma.$disconnect();
    }
    if (pool) await pool.end();
  });

  it("1. Ticket creation with valid branch succeeds and enforces relation", async () => {
    const ticket = await prisma.ticket.create({
      data: {
        ticketNo: "TICK-BRANCH-001",
        subject: "Network issue",
        description: "Switch port down",
        organizationId: testOrgId,
        branchId: branchHqId,
      },
    });

    expect(ticket.id).toBeDefined();
    expect(ticket.branchId).toBe(branchHqId);
  });

  it("2. Creating ticket without branchId fails at database constraint level", async () => {
    await expect(
      (prisma.ticket.create as any)({
        data: {
          ticketNo: "TICK-NO-BRANCH",
          subject: "Invalid Ticket",
          description: "Missing branch",
          organizationId: testOrgId,
          // branchId omitted
        },
      }),
    ).rejects.toThrow();
  });

  it("3. Creating ticket with non-existent branchId fails foreign key constraint", async () => {
    await expect(
      prisma.ticket.create({
        data: {
          ticketNo: "TICK-BAD-BRANCH",
          subject: "Bad Branch Ticket",
          description: "Branch does not exist",
          organizationId: testOrgId,
          branchId: "non_existent_branch_id",
        },
      }),
    ).rejects.toThrow();
  });

  it("4. Branch deletion with existing tickets is blocked by ON DELETE RESTRICT", async () => {
    await expect(
      prisma.branch.delete({
        where: { id: branchHqId },
      }),
    ).rejects.toThrow();
  });

  it("5. Ticket branch reassignment succeeds across active branches", async () => {
    const updated = await prisma.ticket.update({
      where: {
        organizationId_ticketNo: {
          organizationId: testOrgId,
          ticketNo: "TICK-BRANCH-001",
        },
      },
      data: {
        branchId: branchSecondId,
      },
    });

    expect(updated.branchId).toBe(branchSecondId);
  });
});
