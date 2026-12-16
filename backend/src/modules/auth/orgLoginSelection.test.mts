import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const state: { users: any[]; sessions: any[] } = { users: [], sessions: [] };
  const prisma = {
    user: { findMany: vi.fn(async () => state.users) },
    authSession: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `session-${state.sessions.length}`, revokedAt: null, ...data };
        state.sessions.push(row); return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const row = state.sessions.find(s => s.id === where.id && s.userId === where.userId &&
          s.challengeHash === where.challengeHash && !s.revokedAt && s.expiresAt > new Date());
        if (!row) return { count: 0 };
        Object.assign(row, data); return { count: 1 };
      }),
    },
  };
  return { state, prisma };
});
vi.mock("@/lib/prisma.mts", () => ({ prisma: db.prisma }));
vi.mock("@/lib/brcypt.mts", () => ({ default: { comparePassword: async (a: string, b: string) => a === b } }));
import { matchOrgCredentials, createOrgSelection, consumeOrgSelection } from "./orgLoginSelection.mts";

const req = { get: () => "test", ip: "127.0.0.1" } as any;
const account = (id: string, passwordHash: string, portalAccess = true) => ({ id, passwordHash,
  tokenVersion: 0, role: "EMPLOYEE", organization: { name: id }, orgRole: { name: "Agent", portalAccess }, mustSetPassword: false });
beforeEach(() => { db.state.users = []; db.state.sessions = []; process.env.JWT_SECRET = "test-selection-secret"; });

describe("email organization login", () => {
  it("limits lookup to active organization accounts and matches independent passwords", async () => {
    db.state.users = [account("a", "one"), account("b", "two"), account("c", "one", false)];
    expect((await matchOrgCredentials("user@example.test", "one")).map(x => x.id)).toEqual(["a"]);
    expect(db.prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      email: "user@example.test", isActive: true, role: { in: ["ORG_ADMIN", "EMPLOYEE"] }, organization: { status: { not: "SUSPENDED" } },
    }) }));
    expect(await matchOrgCredentials("user@example.test", "wrong")).toEqual([]);
  });
  it("issues a single-use selection for matching accounts only", async () => {
    db.state.users = [account("a", "same"), account("b", "same"), account("c", "other")];
    const matches = await matchOrgCredentials("user@example.test", "same");
    const result = await createOrgSelection(matches, req);
    expect(result.organizations.map(x => x.userId)).toEqual(["a", "b"]);
    expect(JSON.stringify(result.organizations)).not.toContain("passwordHash");
    await expect(consumeOrgSelection(result.challenge, "c")).rejects.toThrow("Invalid credentials");
    await expect(consumeOrgSelection(result.challenge + "x", "a")).rejects.toThrow("Invalid credentials");
    expect(await consumeOrgSelection(result.challenge, "b")).toMatchObject({ id: "b", tokenVersion: 0 });
    await expect(consumeOrgSelection(result.challenge, "a")).rejects.toThrow("Invalid credentials");
  });
});
