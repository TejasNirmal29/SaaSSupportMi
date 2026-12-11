import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sessionFindMany: vi.fn(),
  sessionDeleteMany: vi.fn(),
  challengeFindMany: vi.fn(),
  challengeDeleteMany: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    vendorAccessSession: { findMany: mocks.sessionFindMany, deleteMany: mocks.sessionDeleteMany },
    vendorOtpChallenge: { findMany: mocks.challengeFindMany, deleteMany: mocks.challengeDeleteMany },
  },
}));
vi.mock("./mailer.mts", () => ({ default: {} }));

const { cleanupExpiredVendorAccessRecords } = await import("./ticketEmail.outbox.mts");

describe("vendor access record cleanup", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deletes only selected expired or revoked records in bounded batches", async () => {
    mocks.sessionFindMany.mockResolvedValue([{ id: "session-1" }]);
    mocks.challengeFindMany.mockResolvedValue([{ id: "challenge-1" }, { id: "challenge-2" }]);
    mocks.sessionDeleteMany.mockResolvedValue({ count: 1 });
    mocks.challengeDeleteMany.mockResolvedValue({ count: 2 });

    const now = new Date("2026-12-11T00:00:00.000Z");
    const cutoff = new Date("2026-11-11T00:00:00.000Z");
    const result = await cleanupExpiredVendorAccessRecords(now, 17);

    expect(result).toEqual({ sessions: 1, challenges: 2 });
    expect(mocks.sessionFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
      take: 17,
    }));
    expect(mocks.challengeFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { verifiedAt: { lt: cutoff } }] },
      take: 17,
    }));
    expect(mocks.sessionDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["session-1"] } } });
    expect(mocks.challengeDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["challenge-1", "challenge-2"] } } });
  });

  it("caps the delete batch size and skips delete queries when there are no expired records", async () => {
    mocks.sessionFindMany.mockResolvedValue([]);
    mocks.challengeFindMany.mockResolvedValue([]);

    await expect(cleanupExpiredVendorAccessRecords(new Date(), 50_000)).resolves.toEqual({ sessions: 0, challenges: 0 });
    expect(mocks.sessionFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5000 }));
    expect(mocks.challengeFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5000 }));
    expect(mocks.sessionDeleteMany).not.toHaveBeenCalled();
    expect(mocks.challengeDeleteMany).not.toHaveBeenCalled();
  });
});
