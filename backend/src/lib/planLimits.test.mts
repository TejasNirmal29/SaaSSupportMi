import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  findUniqueMock,
  userCountMock,
  customerCountMock,
  executeRawMock,
  updateMock,
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  userCountMock: vi.fn(),
  customerCountMock: vi.fn(),
  executeRawMock: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    organization: {
      findUnique: findUniqueMock,
      update: updateMock,
      updateMany: vi.fn(),
    },
    user: { count: userCountMock },
    customer: { count: customerCountMock },
    $executeRaw: executeRawMock,
    $transaction: async (callback: (tx: any) => Promise<void>) => callback({
      $queryRaw: vi.fn(), $executeRaw: executeRawMock,
      organization: { findUnique: findUniqueMock, update: updateMock },
    }),
  },
}));

import {
  assertFeature,
  reserveStorageBytes,
  bytesToStorageMb,
  getPlanUsage,
} from "./planLimits.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

function makePlan(overrides: Record<string, unknown> = {}) {
  return {
    id: "plan1",
    code: "BASIC",
    name: "Basic",
    description: null,
    supportTier: "48h",
    sortOrder: 1,
    maxAgents: 50,
    maxOrgAdmins: 2,
    maxTicketsMonth: 250,
    maxContacts: 200,
    storageMb: 10240,
    featureTicketing: true,
    featureAssignAgents: true,
    featureEmailNotifications: true,
    featureAuditLogs: true,
    featureRbac: true,
    featureReports: false,
    featureSla: false,
    featureMfa: true,
    featureMultiBranch: true,
    featureLiveChat: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeOrg(planOverrides: Record<string, unknown> = {}) {
  return {
    id: "org1",
    name: "Acme",
    slug: "acme",
    status: "ACTIVE",
    planId: "plan1",
    monthKey: new Date().getUTCFullYear() * 100 + new Date().getUTCMonth() + 1,
    ticketCountMonth: 10,
    storageUsedBytes: 0n,
    createdAt: new Date(),
    updatedAt: new Date(),
    plan: makePlan(planOverrides),
  };
}

describe("bytesToStorageMb", () => {
  it("converts bytes to whole MB", () => {
    expect(bytesToStorageMb(1024 * 1024)).toBe(1);
    expect(bytesToStorageMb(10240n * 1024n * 1024n)).toBe(10240);
  });
});

describe("reserveStorageBytes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reserves when under quota", async () => {
    findUniqueMock.mockResolvedValue(makeOrg({ storageMb: 10240 }));
    executeRawMock.mockResolvedValue(1);
    await expect(
      reserveStorageBytes("org1", 1024 * 1024),
    ).resolves.toBeUndefined();
    expect(executeRawMock).toHaveBeenCalled();
  });

  it("rejects when conditional update affects 0 rows", async () => {
    findUniqueMock.mockResolvedValue(makeOrg({ storageMb: 10240 }));
    executeRawMock.mockResolvedValue(0);
    await expect(reserveStorageBytes("org1", 1)).rejects.toBeInstanceOf(
      AppError,
    );
  });

  it("increments without quota check when storageMb is null", async () => {
    findUniqueMock.mockResolvedValue(makeOrg({ storageMb: null }));
    updateMock.mockResolvedValue({});
    await expect(
      reserveStorageBytes("org1", 10 * 1024 * 1024 * 1024),
    ).resolves.toBeUndefined();
    expect(updateMock).toHaveBeenCalled();
    expect(executeRawMock).not.toHaveBeenCalled();
  });
});

describe("assertFeature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("denies when feature flag is false", async () => {
    findUniqueMock.mockResolvedValue(
      makeOrg({ featureReports: false, featureSla: false }),
    );
    await expect(assertFeature("org1", "reports")).rejects.toBeInstanceOf(
      AppError,
    );
    await expect(assertFeature("org1", "sla")).rejects.toBeInstanceOf(AppError);
  });

  it("allows when feature flag is true", async () => {
    findUniqueMock.mockResolvedValue(makeOrg({ featureAuditLogs: true }));
    await expect(assertFeature("org1", "auditLogs")).resolves.toBeUndefined();
  });
});

describe("getPlanUsage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns finite remaining when limits are set", async () => {
    const org = makeOrg({
      maxAgents: 50,
      maxOrgAdmins: 2,
      maxContacts: 200,
      maxTicketsMonth: 250,
      storageMb: 10240,
    });
    org.ticketCountMonth = 100;
    org.storageUsedBytes = 512n * 1024n * 1024n;
    findUniqueMock.mockResolvedValue(org);
    userCountMock
      .mockResolvedValueOnce(10) // agents
      .mockResolvedValueOnce(1); // org admins
    customerCountMock.mockResolvedValue(20);

    const snap = await getPlanUsage("org1");
    expect(snap.remaining.agents).toBe(40);
    expect(snap.remaining.orgAdmins).toBe(1);
    expect(snap.remaining.contacts).toBe(180);
    expect(snap.remaining.ticketsThisMonth).toBe(150);
    expect(snap.usage.storageUsedMb).toBe(512);
    expect(snap.remaining.storageMb).toBe(10240 - 512);
  });

  it("returns null remaining for unlimited limits", async () => {
    const org = makeOrg({
      maxAgents: null,
      maxOrgAdmins: null,
      maxTicketsMonth: null,
      maxContacts: 1000,
      storageMb: null,
    });
    findUniqueMock.mockResolvedValue(org);
    userCountMock.mockResolvedValue(0);
    customerCountMock.mockResolvedValue(0);

    const snap = await getPlanUsage("org1");
    expect(snap.remaining.agents).toBeNull();
    expect(snap.remaining.orgAdmins).toBeNull();
    expect(snap.remaining.ticketsThisMonth).toBeNull();
    expect(snap.remaining.storageMb).toBeNull();
    expect(snap.remaining.contacts).toBe(1000);
  });
});
