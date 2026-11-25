import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { assertTestDatabase, requireTestDatabaseUrl } from "@/lib/test-safety-guard.mts";
import orgStructureService from "./service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";

const TEST_DB_URL = requireTestDatabaseUrl();

describe("OrgStructure (Department & Branch Management) Real DB Integration Tests", () => {
  let pool: pg.Pool;
  let prisma: PrismaClient;

  const suffix = crypto.randomUUID();
  const testOrgId = `org_dept_audit_${suffix}`;
  const foreignOrgId = `org_foreign_${suffix}`;
  const adminUserId = `user_dept_admin_${suffix}`;
  const employeeUserId = `user_dept_employee_${suffix}`;
  const foreignUserId = `user_foreign_employee_${suffix}`;

  const adminActor = {
    id: adminUserId,
    name: "Dept Admin",
    role: "ORG_ADMIN",
    organizationId: testOrgId,
  } as unknown as JWTPayload;

  beforeAll(async () => {
    assertTestDatabase(TEST_DB_URL);
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool as any) });
    await prisma.$connect();

    // Clean up
    await prisma.ticket.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.branchMembership.deleteMany({ where: { user: { organizationId: { in: [testOrgId, foreignOrgId] } } } });
    await prisma.department.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.branch.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.user.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [testOrgId, foreignOrgId] } } });

    const plan = await prisma.plan.findFirst({ where: { code: "ENTERPRISE" } });

    // Seed test organizations
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Dept Audit Test Org",
        slug: `dept-audit-${suffix}`,
        planId: plan!.id,
        monthKey: 202611,
      },
    });

    await prisma.organization.create({
      data: {
        id: foreignOrgId,
        name: "Foreign Test Org",
        slug: `foreign-test-${suffix}`,
        planId: plan!.id,
        monthKey: 202611,
      },
    });

    // Seed users
    await prisma.user.create({
      data: {
        id: adminUserId,
        name: "Dept Admin User",
        email: "deptadmin@test.org",
        phone: "9876543210",
        passwordHash: "hash123",
        role: "ORG_ADMIN",
        organizationId: testOrgId,
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        id: employeeUserId,
        name: "Dept Employee User",
        email: "deptemp@test.org",
        phone: "9876543211",
        passwordHash: "hash123",
        role: "EMPLOYEE",
        organizationId: testOrgId,
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        id: foreignUserId,
        name: "Foreign User",
        email: "foreign@test.org",
        phone: "9876543212",
        passwordHash: "hash123",
        role: "EMPLOYEE",
        organizationId: foreignOrgId,
        isActive: true,
      },
    });
  });

  afterAll(async () => {
    try {
      await prisma.ticket.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
      await prisma.branchMembership.deleteMany({ where: { user: { organizationId: { in: [testOrgId, foreignOrgId] } } } });
      await prisma.department.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
      await prisma.branch.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
      await prisma.user.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
      await prisma.organization.deleteMany({ where: { id: { in: [testOrgId, foreignOrgId] } } });
      await prisma.$disconnect();
      await pool.end();
    } catch {
      // ignore teardown error
    }
  });

  it("1. Successfully creates a department with valid fields and manager", async () => {
    const dept = await orgStructureService.createDepartment(
      {
        name: "Engineering Support",
        code: "ENG",
        email: "eng@test.org",
        managerId: employeeUserId,
      },
      adminActor,
    );

    expect(dept).toBeDefined();
    expect(dept.name).toBe("Engineering Support");
    expect(dept.code).toBe("ENG");
    expect(dept.email).toBe("eng@test.org");
    expect(dept.managerId).toBe(employeeUserId);
    expect(dept.isActive).toBe(true);

    const saved = await prisma.department.findUnique({ where: { id: dept.id } });
    expect(saved).not.toBeNull();
    expect(saved?.organizationId).toBe(testOrgId);
  });

  it("2. Rejects foreign organization manager assignment", async () => {
    await expect(
      orgStructureService.createDepartment(
        {
          name: "Security Dept",
          code: "SEC",
          managerId: foreignUserId,
        },
        adminActor,
      ),
    ).rejects.toThrow("Manager must be an active user in this organization");
  });

  it("3. Updates department details and manager assignment", async () => {
    const existing = await prisma.department.findFirst({
      where: { organizationId: testOrgId, code: "ENG" },
    });
    expect(existing).not.toBeNull();

    const updated = await orgStructureService.updateDepartment(
      existing!.id,
      {
        name: "Engineering & Devops Support",
        code: "ENG-DEVOPS",
        managerId: adminUserId,
      },
      adminActor,
    );

    expect(updated.name).toBe("Engineering & Devops Support");
    expect(updated.code).toBe("ENG-DEVOPS");
    expect(updated.managerId).toBe(adminUserId);

    const reloaded = await prisma.department.findUnique({ where: { id: existing!.id } });
    expect(reloaded?.name).toBe("Engineering & Devops Support");
    expect(reloaded?.managerId).toBe(adminUserId);
  });

  it("4. Removes manager assignment (set to null)", async () => {
    const existing = await prisma.department.findFirst({
      where: { organizationId: testOrgId, code: "ENG-DEVOPS" },
    });

    const updated = await orgStructureService.updateDepartment(
      existing!.id,
      {
        managerId: null,
      },
      adminActor,
    );

    expect(updated.managerId).toBeNull();
    const reloaded = await prisma.department.findUnique({ where: { id: existing!.id } });
    expect(reloaded?.managerId).toBeNull();
  });

  it("5. Prevents deletion when department has assigned members or tickets", async () => {
    const dept = await prisma.department.findFirst({
      where: { organizationId: testOrgId },
    });

    // Link a user to this department
    await prisma.user.update({
      where: { id: employeeUserId },
      data: { departmentId: dept!.id },
    });

    await expect(
      orgStructureService.deleteDepartment(dept!.id, adminActor),
    ).rejects.toThrow("This department has members or tickets");

    // Unlink user
    await prisma.user.update({
      where: { id: employeeUserId },
      data: { departmentId: null },
    });
  });

  it("6. Successfully deletes department once dependencies are clear", async () => {
    const dept = await prisma.department.findFirst({
      where: { organizationId: testOrgId },
    });

    const res = await orgStructureService.deleteDepartment(dept!.id, adminActor);
    expect(res.deleted).toBe(true);

    const deleted = await prisma.department.findUnique({ where: { id: dept!.id } });
    expect(deleted).toBeNull();
  });

  it("7. Creates, assigns branch manager and verifies multi-branch capability", async () => {
    const branch1 = await orgStructureService.createBranch(
      {
        name: "Pune HQ",
        code: "PNQ",
        address: "Senapati Bapat Road, Pune",
        managerId: adminUserId,
      },
      adminActor,
    );

    expect(branch1).toBeDefined();
    expect(branch1.name).toBe("Pune HQ");
    expect(branch1.managerId).toBe(adminUserId);

    const branch2 = await orgStructureService.createBranch(
      {
        name: "Mumbai Branch",
        code: "BOM",
        address: "BKC, Mumbai",
        managerId: employeeUserId,
      },
      adminActor,
    );

    expect(branch2).toBeDefined();
    expect(branch2.managerId).toBe(employeeUserId);

    // Verify manager change
    const updatedBranch2 = await orgStructureService.updateBranch(
      branch2.id,
      { managerId: adminUserId },
      adminActor,
    );
    expect(updatedBranch2.managerId).toBe(adminUserId);

    // Verify manager removal
    const clearedBranch2 = await orgStructureService.updateBranch(
      branch2.id,
      { managerId: null },
      adminActor,
    );
    expect(clearedBranch2.managerId).toBeNull();
  });
});
