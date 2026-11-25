import { PrismaClient } from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { assertTestDatabase } from "../src/lib/test-safety-guard.mts";

const databaseUrl = process.env.TEST_DATABASE_URL;
assertTestDatabase(databaseUrl);
if (!databaseUrl || process.env.DATABASE_URL !== databaseUrl) {
  throw new Error("[TEST PREFLIGHT] Playwright requires DATABASE_URL and TEST_DATABASE_URL to match.");
}

const runId = process.env.GITHUB_RUN_ID ?? `local-${randomUUID()}`;
const orgSlug = `ci-e2e-${runId.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
const adminEmail = `ci-admin-${runId}@example.invalid`;
const employeeEmail = `ci-employee-${runId}@example.invalid`;
const password = "CI-only-acceptance-password-7824";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

// Register ownership before creating rows so the always-run cleanup can remove a partial fixture.
process.env.E2E_ORG_SLUG = orgSlug;
if (process.env.GITHUB_ENV) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(process.env.GITHUB_ENV, `E2E_ORG_SLUG=${orgSlug}\n`);
}

try {
  const existingOrg = await prisma.organization.findUnique({ where: { slug: orgSlug }, select: { id: true } });
  if (existingOrg) throw new Error(`Playwright fixture ${orgSlug} already exists; clean it up explicitly before reseeding.`);
  const plan = await prisma.plan.findUnique({ where: { code: "ENTERPRISE" } });
  if (!plan) throw new Error("Enterprise plan fixture missing; run the isolated DB seed first.");

  const org = await prisma.organization.create({
    data: {
      name: `CI Acceptance ${runId}`,
      slug: orgSlug,
      planId: plan.id,
      monthKey: new Date().getUTCFullYear() * 100 + new Date().getUTCMonth() + 1,
    },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, name: "CI Acceptance Branch", code: "CI" },
  });
  const department = await prisma.department.create({
    data: { organizationId: org.id, name: "CI Acceptance Department", code: "CI" },
  });
  const managerOne = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Ananya Sharma",
      email: `ci-manager-one-${runId}@example.invalid`,
      phone: "9000000024",
      employeeId: `E2E-M1-${runId}`,
      passwordHash: await bcrypt.hash(password, 10),
      role: "EMPLOYEE",
      branchId: branch.id,
      departmentId: department.id,
    },
  });
  const managerTwo = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Vikram Malhotra",
      email: `ci-manager-two-${runId}@example.invalid`,
      phone: "9000000025",
      employeeId: `E2E-M2-${runId}`,
      passwordHash: await bcrypt.hash(password, 10),
      role: "EMPLOYEE",
      branchId: branch.id,
      departmentId: department.id,
    },
  });
  const category = await prisma.ticketCategory.create({
    data: { organizationId: org.id, name: "CI Acceptance Category", isDefault: true },
  });
  const admin = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "CI Acceptance Administrator",
      email: adminEmail,
      phone: "9000000021",
      passwordHash: await bcrypt.hash(password, 10),
      role: "ORG_ADMIN",
      isSystemAdmin: true,
      branchId: branch.id,
      departmentId: department.id,
    },
  });
  const employee = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Aarav Reports Technician",
      email: employeeEmail,
      phone: "9000000022",
      employeeId: `E2E-${runId}`,
      passwordHash: await bcrypt.hash(password, 10),
      role: "EMPLOYEE",
      branchId: branch.id,
      departmentId: department.id,
    },
  });
  await prisma.branchMembership.createMany({
    data: [admin, employee, managerOne, managerTwo].map((user) => ({ userId: user.id, branchId: branch.id, isPrimary: true })),
  });
  const customer = await prisma.customer.create({
    data: {
      organizationId: org.id,
      customerId: `E2E-${runId}`,
      companyName: `CI Acceptance Customer ${runId}`,
      pocName: "Acceptance Contact",
      pocPhone: "9000000023",
      pocEmail: `ci-contact-${runId}@example.invalid`,
      city: "Pune",
    },
  });
  await prisma.ticket.create({
    data: {
      organizationId: org.id,
      ticketNo: `E2E-${runId}`,
      channel: "INTERNAL",
      status: "OPEN",
      priority: "MEDIUM",
      source: "INTERNAL",
      subject: `CI acceptance report ticket ${runId}`,
      description: "Synthetic CI-only report fixture.",
      branchId: branch.id,
      departmentId: department.id,
      categoryId: category.id,
      customerId: customer.id,
      assigneeId: employee.id,
      createdByUserId: admin.id,
    },
  });

  const values: Record<string, string> = {
    REPORTS_TEST_API: process.env.PLAYWRIGHT_API_URL ?? "http://127.0.0.1:5000/api/v1",
    REPORTS_TEST_ORG: orgSlug,
    REPORTS_TEST_EMAIL: adminEmail,
    REPORTS_TEST_PASSWORD: password,
    REPORTS_TEST_COMPANY: customer.companyName,
    REPORTS_TEST_TECH: employee.name,
    REPORTS_TEST_EMPLOYEE_ID: employee.employeeId ?? "",
    REPORTS_TEST_BRANCH: branch.id,
    REPORTS_TEST_TECH_ID: employee.id,
    REPORTS_TEST_CUSTOMER_ID: customer.id,
    E2E_ORG_SLUG: orgSlug,
    E2E_EMPLOYEE_EMAIL: employeeEmail,
    E2E_EMPLOYEE_PASSWORD: password,
    E2E_ADMIN_EMAIL: adminEmail,
    E2E_ADMIN_PASSWORD: password,
    E2E_DEPARTMENT_ID: department.id,
    E2E_BRANCH_ID: branch.id,
    E2E_MANAGER_ONE_ID: managerOne.id,
    E2E_MANAGER_TWO_ID: managerTwo.id,
    CATALOG_TEST_ORG_SLUG: orgSlug,
    CATALOG_TEST_EMAIL: adminEmail,
    CATALOG_TEST_PASSWORD: password,
  };
  for (const [key, value] of Object.entries(values)) {
    if (process.env.GITHUB_ENV && key !== "E2E_ORG_SLUG") {
      const { appendFile } = await import("node:fs/promises");
      await appendFile(process.env.GITHUB_ENV, `${key}=${value}\n`);
    }
    process.env[key] = value;
  }
} finally {
  await prisma.$disconnect();
}
