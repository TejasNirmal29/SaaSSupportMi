import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { assertTestDatabase } from "@/lib/test-safety-guard.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import customerImportService from "./import-service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";

const TEST_DB_URL = getIntegrationTestDatabaseUrl();

describe("Customer Bulk Import - Capacity & Performance Verification", () => {
  let pool: pg.Pool;
  let testPrisma: PrismaClient;

  const perfOrgId = "perf_test_org";
  const perfAdmin = {
    id: "perf_admin_user",
    name: "Perf Admin",
    role: "ORG_ADMIN",
    organizationId: perfOrgId,
  } as unknown as JWTPayload;

  beforeAll(async () => {
    assertTestDatabase(TEST_DB_URL);
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    testPrisma = new PrismaClient({ adapter: new PrismaPg(pool as any) });
    await testPrisma.$connect();

    await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: perfOrgId } });
    await testPrisma.customer.deleteMany({ where: { organizationId: perfOrgId } });
    await testPrisma.user.deleteMany({ where: { organizationId: perfOrgId } });
    await testPrisma.organization.deleteMany({ where: { id: perfOrgId } });

    const plan = await testPrisma.plan.findFirst({ where: { code: "ENTERPRISE" } });
    await testPrisma.organization.create({
      data: {
        id: perfOrgId,
        name: "Performance Test Organization",
        slug: "perf-test-org",
        planId: plan!.id,
        monthKey: 202611,
      },
    });

    await testPrisma.user.create({
      data: {
        id: perfAdmin.id,
        email: "perf_admin@perf-test.com",
        name: perfAdmin.name,
        role: "ORG_ADMIN",
        organizationId: perfOrgId,
        passwordHash: "hashPerf",
        phone: "9876543299",
      },
    });
  });

  afterAll(async () => {
    if (testPrisma) {
      await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: perfOrgId } });
      await testPrisma.customer.deleteMany({ where: { organizationId: perfOrgId } });
      await testPrisma.user.deleteMany({ where: { organizationId: perfOrgId } });
      await testPrisma.organization.deleteMany({ where: { id: perfOrgId } });
      await testPrisma.$disconnect();
    }
    if (pool) await pool.end();
  });

  function generateRows(count: number, prefix: string) {
    return Array.from({ length: count }, (_, idx) => ({
      rowNumber: idx + 2,
      companyName: `${prefix} Corp ${idx + 1}`,
      city: "Mumbai",
      address: `Industrial Area Phase ${idx % 5 + 1}`,
      gmapLink: `https://maps.app.goo.gl/${prefix.toLowerCase()}${idx + 1}`,
      pocName: `Contact ${idx + 1}`,
      pocPhone: `9820${String(idx).padStart(6, "0")}`,
      pocEmail: `contact${idx + 1}@${prefix.toLowerCase()}.com`,
    }));
  }

  it("Imports 1 customer and measures latency", async () => {
    const rows = generateRows(1, "PerfOne");
    const start = performance.now();
    const result = await customerImportService.commit(
      {
        rows,
        idempotencyKey: "perf-1-key",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      perfAdmin,
      "127.0.0.1",
    );
    const durationMs = performance.now() - start;
    expect(result.imported).toBe(1);
    expect(durationMs).toBeLessThan(5000);
  });

  it("Imports 10 customers and measures latency", async () => {
    const rows = generateRows(10, "PerfTen");
    const start = performance.now();
    const result = await customerImportService.commit(
      {
        rows,
        idempotencyKey: "perf-10-key",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      perfAdmin,
      "127.0.0.1",
    );
    const durationMs = performance.now() - start;
    expect(result.imported).toBe(10);
    expect(durationMs).toBeLessThan(5000);
  });

  it("Imports 50 customers and measures latency", async () => {
    const rows = generateRows(50, "PerfFifty");
    const start = performance.now();
    const result = await customerImportService.commit(
      {
        rows,
        idempotencyKey: "perf-50-key",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      perfAdmin,
      "127.0.0.1",
    );
    const durationMs = performance.now() - start;
    expect(result.imported).toBe(50);
    expect(durationMs).toBeLessThan(10000);
  });

  it("Imports 100 customers (Maximum Cap) and measures latency", async () => {
    const rows = generateRows(100, "PerfHundred");
    const start = performance.now();
    const result = await customerImportService.commit(
      {
        rows,
        idempotencyKey: "perf-100-key",
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      perfAdmin,
      "127.0.0.1",
    );
    const durationMs = performance.now() - start;
    expect(result.imported).toBe(100);
    expect(result.failed).toBe(0);
    expect(result.invalid).toBe(0);
    // Verify in database
    const count = await testPrisma.customer.count({
      where: { organizationId: perfOrgId, companyName: { startsWith: "PerfHundred" } },
    });
    expect(count).toBe(100);
    expect(durationMs).toBeLessThan(15000);
  });

  it("Rejects 101 customers enforcing maximum row boundary", async () => {
    const rows = generateRows(101, "PerfOverMax");
    await expect(
      customerImportService.commit(
        {
          rows,
          idempotencyKey: "perf-101-key",
          confirmPartial: true,
          confirmPossibleDuplicates: true,
          confirmRepeatAsNew: true,
        },
        perfAdmin,
        "127.0.0.1",
      ),
    ).rejects.toThrow(/100/);
  });
});
