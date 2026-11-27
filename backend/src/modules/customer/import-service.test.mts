import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  createCustomerInTransaction: vi.fn(),
  auditLog: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/planLimits.mts", () => ({
  assertCanAddContact: vi.fn(),
  requireOrganizationId: (id: string | null | undefined) => {
    if (!id) throw new Error("organization required");
    return id;
  },
}));
vi.mock("@/utils/audit.service.mts", () => ({ default: { log: mocks.auditLog } }));
vi.mock("./service.mts", () => ({ default: { createCustomerInTransaction: mocks.createCustomerInTransaction } }));

import service from "./import-service.mts";
import { CustomerImportRowsDto } from "./dto.mts";

const actor = {
  id: "admin-one", name: "Org Admin", role: "ORG_ADMIN" as const,
  isSystemAdmin: false, superAdminLevel: null, tokenVersion: 1,
  organizationId: "org-one", planCode: "BASIC", features: null,
  orgRoleId: "role-admin", orgRoleName: "Admin", orgRoleSlug: "org-owner",
  permissions: [], ticketVisibility: "ORGANIZATION" as const,
};
const row = (overrides: Record<string, unknown> = {}) => ({
  rowNumber: 2, companyName: "Asha Engineering", city: "Pune", address: "",
  gmapLink: "", pocName: "Asha Mehta", pocPhone: "+91 98765-43210",
  pocEmail: " ASHA@Example.com ", ...overrides,
});

function makeTx() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    customerImportBatch: { findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
  };
}

describe("customer import service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$transaction.mockImplementation(async (callback: (tx: ReturnType<typeof makeTx>) => unknown) => callback(makeTx()));
    mocks.createCustomerInTransaction.mockResolvedValue({ id: "customer-id", customerId: "CUS-0001", companyName: "Asha Engineering" });
    mocks.auditLog.mockResolvedValue(undefined);
  });

  it("checks possible company matches only inside the actor organization", async () => {
    const tx = makeTx();
    tx.$queryRaw.mockResolvedValue([{ companyName: "asha   engineering" }]);
    const result = await service.validateRows([row()], actor, tx as never);
    expect(JSON.stringify(tx.$queryRaw.mock.calls[0])).toContain("org-one");
    expect(String(tx.$queryRaw.mock.calls[0][0])).toContain('"organizationId"');
    expect(result[0].possibleDuplicate).toBe(true);
    expect(result[0].normalized?.pocPhone).toBe("9876543210");
  });

  it("requires explicit confirmation for possible matches and never updates the existing customer", async () => {
    const tx = makeTx();
    tx.$queryRaw.mockImplementation((query: TemplateStringsArray) => query.join("").includes('SELECT "companyName"') ? [{ companyName: "Asha Engineering" }] : []);
    mocks.prisma.$transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
    const input = { rows: [row()], idempotencyKey: "98a76543-21ab-4cde-8f01-123456789abc", confirmPartial: false, confirmPossibleDuplicates: false };
    await expect(service.commit(input as never, actor)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.createCustomerInTransaction).not.toHaveBeenCalled();
    const result = await service.commit({ ...input, confirmPossibleDuplicates: true } as never, actor);
    expect(result).toMatchObject({ processed: 1, imported: 1, possibleDuplicates: 1, replayed: false });
    expect(mocks.createCustomerInTransaction).toHaveBeenCalledTimes(1);
    expect(tx.customerImportBatch.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: "org-one", actorUserId: "admin-one" }) }));
  });

  it("replays the stored result for the same idempotency key without creating customers again", async () => {
    const tx = makeTx();
    tx.customerImportBatch.findUnique.mockResolvedValue({
      requestHash: expect.anything(),
      result: { processed: 1, imported: 1, contactsCreated: 1, possibleDuplicates: 0, invalid: 0, failed: 0, rows: [] },
    });
    // The stored hash is filled from the first call, emulating the idempotency ledger.
    mocks.prisma.$transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
    const input = { rows: [row()], idempotencyKey: "98a76543-21ab-4cde-8f01-123456789abc", confirmPartial: false, confirmPossibleDuplicates: false };
    const firstHash = await import("node:crypto").then(({ createHash }) => createHash("sha256").update(JSON.stringify(input.rows)).digest("hex"));
    tx.customerImportBatch.findUnique.mockResolvedValue({ requestHash: firstHash, result: { processed: 1, imported: 1, contactsCreated: 1, possibleDuplicates: 0, invalid: 0, failed: 0, rows: [] } });
    const result = await service.commit(input as never, actor);
    expect(result).toMatchObject({ imported: 1, replayed: true });
    expect(mocks.createCustomerInTransaction).not.toHaveBeenCalled();
    expect(tx.customerImportBatch.create).not.toHaveBeenCalled();
  });

  it("requires explicit confirmation before the same payload can be imported as a new batch", async () => {
    const tx = makeTx();
    mocks.prisma.$transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
    tx.customerImportBatch.findFirst.mockResolvedValue({ payloadHash: "previous", createdAt: new Date() });
    const input = { rows: [row()], idempotencyKey: "98a76543-21ab-4cde-8f01-123456789abc", confirmPartial: false, confirmPossibleDuplicates: true };
    await expect(service.commit(input as never, actor)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.createCustomerInTransaction).not.toHaveBeenCalled();
    const result = await service.commit({ ...input, confirmRepeatAsNew: true } as never, actor);
    expect(result).toMatchObject({ imported: 1, replayed: false });
    expect(tx.customerImportBatch.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ payloadHash: expect.any(String) }) }));
  });

  it("rejects duplicate source row numbers before preview or commit", () => {
    const parsed = CustomerImportRowsDto.safeParse({ rows: [row(), row()] });
    expect(parsed.success).toBe(false);
  });
});
