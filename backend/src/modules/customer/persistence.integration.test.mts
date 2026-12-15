import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { assertTestDatabase } from "@/lib/test-safety-guard.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import customerImportService from "./import-service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";

const TEST_DB_URL = getIntegrationTestDatabaseUrl();

describe("Customer Bulk Import - Real PostgreSQL Persistence Integration Tests", () => {
  let pool: pg.Pool;
  let testPrisma: PrismaClient;

  const testOrgId = "test_org_persist_1";
  const testUserId = "test_user_admin_1";
  const actor = {
    id: testUserId,
    name: "Test Admin",
    role: "ORG_ADMIN",
    organizationId: testOrgId,
  } as unknown as JWTPayload;

  beforeAll(async () => {
    // 1. Verify safety guard
    assertTestDatabase(TEST_DB_URL);

    // 2. Setup connection to isolated PostgreSQL on port 55435
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    const adapter = new PrismaPg(pool as any);
    testPrisma = new PrismaClient({ adapter });
    await testPrisma.$connect();

    // 3. Clean up any existing data for test tenant
    await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: testOrgId } });
    await testPrisma.customer.deleteMany({ where: { organizationId: testOrgId } });
    await testPrisma.user.deleteMany({ where: { organizationId: testOrgId } });
    await testPrisma.organization.deleteMany({ where: { id: testOrgId } });

    // 4. Create synthetic organization & authorized admin
    // Check or create plan
    let plan = await testPrisma.plan.findFirst({ where: { code: "ENTERPRISE" } });
    if (!plan) {
      plan = await testPrisma.plan.create({
        data: {
          id: "plan_test_enterprise",
          code: "ENTERPRISE",
          name: "Enterprise Plan",
          maxContacts: 1000,
          maxAgents: 100,
        },
      });
    }

    await testPrisma.organization.create({
      data: {
        id: testOrgId,
        name: "Test Persistence Organization",
        slug: "test-persist-org",
        planId: plan.id,
        monthKey: 202611,
      },
    });

    await testPrisma.user.create({
      data: {
        id: testUserId,
        email: "admin@testorg.com",
        name: actor.name,
        role: "ORG_ADMIN",
        organizationId: testOrgId,
        passwordHash: "dummy_hashed_password",
        phone: "9876543210",
      },
    });
  });

  afterAll(async () => {
    if (testPrisma) {
      await testPrisma.customerImportBatch.deleteMany({ where: { organizationId: testOrgId } });
      await testPrisma.customer.deleteMany({ where: { organizationId: testOrgId } });
      await testPrisma.user.deleteMany({ where: { organizationId: testOrgId } });
      await testPrisma.organization.deleteMany({ where: { id: testOrgId } });
      await testPrisma.$disconnect();
    }
    if (pool) {
      await pool.end();
    }
  });

  it("1. Preview and validate operations NEVER create customers in the database", async () => {
    const previewRows = [
      {
        rowNumber: 2,
        companyName: "Preview Only Corp",
        city: "Mumbai",
        address: "Marine Lines 100",
        gmapLink: "https://maps.app.goo.gl/previewonly",
        pocName: "Preview Contact",
        pocPhone: "9876543210",
        pocEmail: "preview@previewonly.com",
      },
    ];

    const previewResult = await customerImportService.previewFromRows(previewRows, actor);
    expect(previewResult.summary.valid).toBe(1);

    // Direct DB query verification
    const inDb = await testPrisma.customer.findFirst({
      where: { organizationId: testOrgId, companyName: "Preview Only Corp" },
    });
    expect(inDb).toBeNull();

    const batches = await testPrisma.customerImportBatch.findMany({
      where: { organizationId: testOrgId },
    });
    expect(batches.length).toBe(0);
  });

  it("2. Persists one valid customer into PostgreSQL and records ledger", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Acme Industrial Sol",
        city: "Pune",
        address: "Kharadi IT Park Tower 2",
        gmapLink: "https://maps.app.goo.gl/acmepune",
        pocName: "Rajesh Kumar",
        pocPhone: "9822012345",
        pocEmail: "rajesh@acmeindustrial.com",
      },
    ];

    const idempotencyKey = "key-test-single-1";
    const commitResult = await customerImportService.commit(
      {
        rows,
        idempotencyKey,
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      actor,
      "127.0.0.1",
    );

    expect(commitResult.imported).toBe(1);
    expect(commitResult.contactsCreated).toBe(1);
    expect(commitResult.failed).toBe(0);
    expect(commitResult.invalid).toBe(0);

    // Query PostgreSQL directly
    const customer = await testPrisma.customer.findFirst({
      where: { organizationId: testOrgId, companyName: "Acme Industrial Sol" },
    });
    expect(customer).not.toBeNull();
    expect(customer?.customerId).toMatch(/^CUS-\d{4}$/);
    expect(customer?.city).toBe("Pune");
    expect(customer?.address).toBe("Kharadi IT Park Tower 2");
    expect(customer?.gmapLink).toBe("https://maps.app.goo.gl/acmepune");
    expect(customer?.pocName).toBe("Rajesh Kumar");
    expect(customer?.pocPhone).toBe("9822012345");
    expect(customer?.pocEmail).toBe("rajesh@acmeindustrial.com");
    expect(customer?.isActive).toBe(true);
    expect(customer?.portalEnabled).toBe(false);

    // Query Ledger
    const batch = await testPrisma.customerImportBatch.findUnique({
      where: { organizationId_idempotencyKey: { organizationId: testOrgId, idempotencyKey } },
    });
    expect(batch).not.toBeNull();
    expect(batch?.actorUserId).toBe(testUserId);
  });

  it("3. Persists customer with blank optional address and gmapLink", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Minimal Fields Tech",
        city: "Bengaluru",
        address: "",
        gmapLink: "",
        pocName: "Priya Sharma",
        pocPhone: "+91 98110 54321",
        pocEmail: "priya@minimalfields.org",
      },
    ];

    const idempotencyKey = "key-test-blank-optional";
    const commitResult = await customerImportService.commit(
      {
        rows,
        idempotencyKey,
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      actor,
      "127.0.0.1",
    );

    expect(commitResult.imported).toBe(1);

    const customer = await testPrisma.customer.findFirst({
      where: { organizationId: testOrgId, companyName: "Minimal Fields Tech" },
    });
    expect(customer).not.toBeNull();
    expect(customer?.address).toBeNull();
    expect(customer?.gmapLink).toBeNull();
    expect(customer?.pocPhone).toBe("9811054321"); // normalized
  });

  it("4. Idempotency replay with identical key returns recorded result without creating duplicate records", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Acme Industrial Sol",
        city: "Pune",
        address: "Kharadi IT Park Tower 2",
        gmapLink: "https://maps.app.goo.gl/acmepune",
        pocName: "Rajesh Kumar",
        pocPhone: "9822012345",
        pocEmail: "rajesh@acmeindustrial.com",
      },
    ];

    const idempotencyKey = "key-test-single-1"; // Reusing key from test 2
    const replayResult = await customerImportService.commit(
      {
        rows,
        idempotencyKey,
        confirmPartial: false,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      actor,
      "127.0.0.1",
    );

    expect(replayResult.imported).toBe(1);
    expect(replayResult.replayed).toBe(true);

    // Verify count in DB did NOT increase
    const count = await testPrisma.customer.count({
      where: { organizationId: testOrgId, companyName: "Acme Industrial Sol" },
    });
    expect(count).toBe(1);
  });

  it("5. Reusing same idempotency key with different payload throws HTTP 409", async () => {
    const differentRows = [
      {
        rowNumber: 2,
        companyName: "Completely Different Company",
        city: "Delhi",
        pocName: "Amit Shah",
        pocPhone: "9810012345",
        pocEmail: "amit@diff.com",
      },
    ];

    const idempotencyKey = "key-test-single-1"; // Reusing key with different data
    await expect(
      customerImportService.commit(
        {
          rows: differentRows,
          idempotencyKey,
          confirmPartial: false,
          confirmPossibleDuplicates: false,
          confirmRepeatAsNew: false,
        },
        actor,
        "127.0.0.1",
      ),
    ).rejects.toThrow(/already used for different data/i);
  });

  it("6. Replaying identical payload with fresh key without confirmation throws repeat warning 409", async () => {
    const rows = [
      {
        rowNumber: 2,
        companyName: "Acme Industrial Sol",
        city: "Pune",
        address: "Kharadi IT Park Tower 2",
        gmapLink: "https://maps.app.goo.gl/acmepune",
        pocName: "Rajesh Kumar",
        pocPhone: "9822012345",
        pocEmail: "rajesh@acmeindustrial.com",
      },
    ];

    const freshKey = "key-test-fresh-duplicate-payload";
    await expect(
      customerImportService.commit(
        {
          rows,
          idempotencyKey: freshKey,
          confirmPartial: false,
          confirmPossibleDuplicates: false,
          confirmRepeatAsNew: false, // NOT confirmed
        },
        actor,
        "127.0.0.1",
      ),
    ).rejects.toThrow(/imported before/i);
  });

  it("7. Handling mixed valid and invalid rows with confirmPartial=true", async () => {
    const mixedRows = [
      {
        rowNumber: 2,
        companyName: "Valid Row Enterprise",
        city: "Nagpur",
        pocName: "Nitin G",
        pocPhone: "9823012345",
        pocEmail: "nitin@validrow.com",
      },
      {
        rowNumber: 3,
        companyName: "Invalid Phone Row",
        city: "Nagpur",
        pocName: "Bad Phone",
        pocPhone: "12345", // INVALID
        pocEmail: "bad@phone.com",
      },
    ];

    // Without confirmPartial, should fail
    await expect(
      customerImportService.commit(
        {
          rows: mixedRows,
          idempotencyKey: "key-test-mixed-unconfirmed",
          confirmPartial: false,
          confirmPossibleDuplicates: false,
          confirmRepeatAsNew: false,
        },
        actor,
        "127.0.0.1",
      ),
    ).rejects.toThrow(/Some rows are invalid/i);

    // With confirmPartial = true, should import valid row and report invalid row
    const result = await customerImportService.commit(
      {
        rows: mixedRows,
        idempotencyKey: "key-test-mixed-confirmed",
        confirmPartial: true,
        confirmPossibleDuplicates: false,
        confirmRepeatAsNew: false,
      },
      actor,
      "127.0.0.1",
    );

    expect(result.imported).toBe(1);
    expect(result.invalid).toBe(1);

    const validCustomer = await testPrisma.customer.findFirst({
      where: { organizationId: testOrgId, companyName: "Valid Row Enterprise" },
    });
    expect(validCustomer).not.toBeNull();

    const invalidCustomer = await testPrisma.customer.findFirst({
      where: { organizationId: testOrgId, companyName: "Invalid Phone Row" },
    });
    expect(invalidCustomer).toBeNull();
  });
});
