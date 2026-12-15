import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { assertTestDatabase } from "@/lib/test-safety-guard.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import customerImportService from "./import-service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

const TEST_DB_URL = getIntegrationTestDatabaseUrl();

describe("Customer Bulk Import - Security & Concurrency Integration Tests", () => {
  let pool: pg.Pool;
  let testPrisma: PrismaClient;

  const orgA = "sec_test_org_a";
  const orgB = "sec_test_org_b";

  const adminA = {
    id: "sec_admin_a",
    name: "Admin A",
    role: "ORG_ADMIN",
    organizationId: orgA,
  } as unknown as JWTPayload;

  const adminB = {
    id: "sec_admin_b",
    name: "Admin B",
    role: "ORG_ADMIN",
    organizationId: orgB,
  } as unknown as JWTPayload;

  beforeAll(async () => {
    assertTestDatabase(TEST_DB_URL);
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    testPrisma = new PrismaClient({ adapter: new PrismaPg(pool as any) });
    await testPrisma.$connect();

    // Clean up
    for (const org of [orgA, orgB]) {
      await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: org } });
      await testPrisma.customer.deleteMany({ where: { organizationId: org } });
      await testPrisma.user.deleteMany({ where: { organizationId: org } });
      await testPrisma.organization.deleteMany({ where: { id: org } });
    }
    await testPrisma.plan.deleteMany({ where: { id: "plan_test_limited" } });

    const plan = await testPrisma.plan.findFirst({ where: { code: "ENTERPRISE" } });

    // Create Tenant A & Tenant B
    for (const [orgId, slug, name] of [
      [orgA, "slug-org-a", "Tenant Alpha"],
      [orgB, "slug-org-b", "Tenant Beta"],
    ]) {
      await testPrisma.organization.create({
        data: {
          id: orgId,
          name,
          slug,
          planId: plan!.id,
          monthKey: 202611,
        },
      });
    }

    // Create Admins
    await testPrisma.user.create({
      data: {
        id: adminA.id,
        email: "admin_a@tenant-a.com",
        name: adminA.name,
        role: "ORG_ADMIN",
        organizationId: orgA,
        passwordHash: "hashA",
        phone: "9876543201",
      },
    });

    await testPrisma.user.create({
      data: {
        id: adminB.id,
        email: "admin_b@tenant-b.com",
        name: adminB.name,
        role: "ORG_ADMIN",
        organizationId: orgB,
        passwordHash: "hashB",
        phone: "9876543202",
      },
    });
  });

  afterAll(async () => {
    if (testPrisma) {
      for (const org of [orgA, orgB]) {
        await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: org } });
        await testPrisma.customer.deleteMany({ where: { organizationId: org } });
        await testPrisma.user.deleteMany({ where: { organizationId: org } });
        await testPrisma.organization.deleteMany({ where: { id: org } });
      }
      await testPrisma.plan.deleteMany({ where: { id: "plan_test_limited" } });
      await testPrisma.$disconnect();
    }
    if (pool) await pool.end();
  });

  it("1. Organization Isolation: Customers imported by Tenant A are never visible to Tenant B", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Alpha Proprietary Co",
        city: "Mumbai",
        pocName: "Alpha Lead",
        pocPhone: "9820011111",
        pocEmail: "lead@alphaco.com",
      },
    ];

    await customerImportService.commit(
      {
        rows,
        idempotencyKey: "alpha-key-1",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      adminA,
      "127.0.0.1",
    );

    // Verify Tenant A has the customer
    const inOrgA = await testPrisma.customer.findFirst({
      where: { organizationId: orgA, companyName: "Alpha Proprietary Co" },
    });
    expect(inOrgA).not.toBeNull();

    // Verify Tenant B has NO customer
    const inOrgB = await testPrisma.customer.findFirst({
      where: { organizationId: orgB, companyName: "Alpha Proprietary Co" },
    });
    expect(inOrgB).toBeNull();

    // Verify Ledger Isolation
    const ledgerA = await testPrisma.customerImportBatch.findFirst({
      where: { organizationId: orgA, idempotencyKey: "alpha-key-1" },
    });
    expect(ledgerA).not.toBeNull();

    const ledgerB = await testPrisma.customerImportBatch.findFirst({
      where: { organizationId: orgB, idempotencyKey: "alpha-key-1" },
    });
    expect(ledgerB).toBeNull();
  });

  it("2. Cross-Tenant Replay: Tenant B can use the same idempotency key without colliding with Tenant A", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Beta Independent Co",
        city: "Delhi",
        pocName: "Beta Lead",
        pocPhone: "9810022222",
        pocEmail: "lead@betaco.com",
      },
    ];

    // Tenant B uses the same idempotency key 'alpha-key-1'
    const resB = await customerImportService.commit(
      {
        rows,
        idempotencyKey: "alpha-key-1",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      adminB,
      "127.0.0.1",
    );

    expect(resB.imported).toBe(1);
    expect(resB.replayed).toBe(false);

    const inOrgB = await testPrisma.customer.findFirst({
      where: { organizationId: orgB, companyName: "Beta Independent Co" },
    });
    expect(inOrgB).not.toBeNull();
  });

  it("3. Concurrency & Organization Locking: Concurrent import commits are safely serialized", async () => {
    const batch1Rows = [
      {
        rowNumber: 2,
        companyName: "Concurrent Co 1",
        city: "Pune",
        pocName: "Poc 1",
        pocPhone: "9822011111",
        pocEmail: "c1@concurrent.com",
      },
    ];
    const batch2Rows = [
      {
        rowNumber: 2,
        companyName: "Concurrent Co 2",
        city: "Pune",
        pocName: "Poc 2",
        pocPhone: "9822022222",
        pocEmail: "c2@concurrent.com",
      },
    ];

    const [res1, res2] = await Promise.all([
      customerImportService.commit(
        {
          rows: batch1Rows,
          idempotencyKey: "concurrent-key-1",
          confirmPartial: false,
          confirmPossibleDuplicates: false,
          confirmRepeatAsNew: false,
        },
        adminA,
        "127.0.0.1",
      ),
      customerImportService.commit(
        {
          rows: batch2Rows,
          idempotencyKey: "concurrent-key-2",
          confirmPartial: false,
          confirmPossibleDuplicates: false,
          confirmRepeatAsNew: false,
        },
        adminA,
        "127.0.0.1",
      ),
    ]);

    expect(res1.imported).toBe(1);
    expect(res2.imported).toBe(1);

    const count = await testPrisma.customer.count({
      where: { organizationId: orgA, companyName: { startsWith: "Concurrent Co" } },
    });
    expect(count).toBe(2);
  });

  it("4. Subscription Customer Limit Enforcement: Import fails row if contact limit is exceeded", async () => {
    // Create a plan with maxContacts = 2 for Tenant B
    const limitedPlan = await testPrisma.plan.create({
      data: {
        id: "plan_test_limited",
        code: "TEST_LIMITED",
        name: "Test Limited Plan",
        maxContacts: 2,
      },
    });

    await testPrisma.organization.update({
      where: { id: orgB },
      data: { planId: limitedPlan.id },
    });

    // orgB already has 1 customer ("Beta Independent Co")
    // Now try to import 2 more customers (total would be 3, exceeding limit 2)
    const excessRows = [
      {
        rowNumber: 2,
        companyName: "Excess Co 1",
        city: "Delhi",
        pocName: "Poc 1",
        pocPhone: "9810033331",
        pocEmail: "ex1@excess.com",
      },
      {
        rowNumber: 3,
        companyName: "Excess Co 2",
        city: "Delhi",
        pocName: "Poc 2",
        pocPhone: "9810033332",
        pocEmail: "ex2@excess.com",
      },
    ];

    const result = await customerImportService.commit(
      {
        rows: excessRows,
        idempotencyKey: "excess-key-1",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      adminB,
      "127.0.0.1",
    );

    // 1 imported (hit cap of 2), 1 failed due to plan limit
    expect(result.imported).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.rows.find((r) => r.status === "failed")?.errors?.[0]?.message).toMatch(/limit/i);

    // Verify database total contacts in Org B is exactly 2
    const totalOrgBCustomers = await testPrisma.customer.count({ where: { organizationId: orgB } });
    expect(totalOrgBCustomers).toBe(2);
  });

  it("5. Capacity enforcement: Rejects payloads over 100 rows", async () => {
    const over100Rows = Array.from({ length: 101 }, (_, idx) => ({
      rowNumber: idx + 2,
      companyName: `Bulk Co ${idx}`,
      city: "City",
      pocName: "Name",
      pocPhone: "9820011111",
      pocEmail: `c${idx}@bulk.com`,
    }));

    await expect(
      customerImportService.commit(
        {
          rows: over100Rows,
          idempotencyKey: "over-100-key",
          confirmPartial: true,
          confirmPossibleDuplicates: true,
          confirmRepeatAsNew: true,
        },
        adminA,
        "127.0.0.1",
      ),
    ).rejects.toThrow(/100/);
  });
});
