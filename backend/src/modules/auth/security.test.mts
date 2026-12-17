import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

const db = vi.hoisted(() => {
  const state: { user: any; sessions: any[]; backups: any[] } = { user: null, sessions: [], backups: [] };
  const matches = (row: any, where: any): boolean => Object.entries(where).every(([key, value]: [string, any]) => {
    const actual = row[key];
    if (value instanceof Date) return actual instanceof Date && +actual === +value;
    if (value && typeof value === "object") {
      if ("gt" in value) return actual instanceof Date && +actual > +value.gt;
      if ("not" in value) return actual !== value.not;
      return false;
    }
    return actual === value;
  });
  const update = (row: any, data: any) => {
    for (const [key, value] of Object.entries(data) as [string, any][])
      row[key] = value && typeof value === "object" && "increment" in value ? row[key] + value.increment : value;
  };
  const prisma = {
    mfaBackupCode: {
      deleteMany: async ({ where }: any) => { const count = state.backups.length; state.backups = state.backups.filter(r => !matches(r, where)); return { count: count - state.backups.length }; },
      createMany: async ({ data }: any) => { state.backups.push(...data); return { count: data.length }; },
      findFirst: async ({ where }: any) => state.backups.find(r => matches(r, where)) || null,
    },
    user: {
      findUniqueOrThrow: async ({ where }: any) => {
        if (state.user?.id !== where.id) throw Error("Missing user");
        return { ...state.user };
      },
      updateMany: async ({ where, data }: any) => {
        if (!state.user || !matches(state.user, where)) return { count: 0 };
        update(state.user, data); return { count: 1 };
      },
    },
    authSession: {
      create: async ({ data }: any) => {
        const row = { id: "session-" + state.sessions.length, revokedAt: null, ...data };
        state.sessions.push(row); return { ...row };
      },
      findFirst: async ({ where }: any) => {
        const row = state.sessions.find(r => matches(r, where)); return row ? { ...row } : null;
      },
      updateMany: async ({ where, data }: any) => {
        const rows = state.sessions.filter(r => matches(r, where)); rows.forEach(r => update(r, data)); return { count: rows.length };
      },
      update: async ({ where, data }: any) => {
        const row = state.sessions.find(r => matches(r, where)); if (!row) throw Error("Missing session");
        update(row, data); return { ...row };
      },
    },
    $transaction: async (fn: any) => {
      const saved = structuredClone(state);
      try { return await fn(prisma); } catch (e) { state.user = saved.user; state.sessions = saved.sessions; state.backups = saved.backups; throw e; }
    },
  };
  return { state, prisma };
});
vi.mock("@/lib/orgContext.mts", () => ({ resolveOrgPlanContext: async (id: string | null) => ({ organizationId: id, planCode: null, features: null }) }));
vi.mock("@/lib/prisma.mts", () => ({ prisma: db.prisma }));
vi.mock("./securityAlerts.mts", () => ({ notifyAccountSecurity: async () => {} }));
vi.mock("@/lib/brcypt.mts", () => ({ default: { comparePassword: async (a: string, b: string) => a === b } }));
vi.mock("@/lib/jwt.mts", async () => {
  const jwt = (await import("jsonwebtoken")).default;
  return { default: {
    sign: (p: any) => jwt.sign(p, process.env.JWT_SECRET!, { expiresIn: "1h" }),
    verify: (t: string) => jwt.verify(t, process.env.JWT_SECRET!),
  } };
});
vi.mock("@/middlewares/error.middleware.mts", () => ({
  AppError: class extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } },
}));
import { changeMfa, cancelMfaSetup, finishPasswordLogin, verifyLoginChallenge, securityStatus, canEnrollMfa } from "./security.mts";

function codeFor(secret: string, now = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of secret) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const digest = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}
const payload = { id: "user-1", name: "Test", role: "EMPLOYEE", tokenVersion: 0, organizationId: "org-1" };
const req = { get: () => "test", ip: "127.0.0.1" } as any;
const setup = () => changeMfa("user-1", "password", "setup", undefined, "session-0", 0);
async function enroll() {
  const result = await setup();
  if (!("secret" in result) || !result.secret || !result.setupId) throw Error("Missing setup");
  await changeMfa("user-1", undefined, "enable", codeFor(result.secret), "session-0", 0, result.setupId);
  return result;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  vi.stubEnv("JWT_SECRET", "test-jwt-secret"); vi.stubEnv("MFA_ENCRYPTION_KEY", "test-encryption-key");
  db.state.user = { id: "user-1", name: "Test", email: "test@example.test", organizationId: "org-1",
    passwordHash: "password", role: "EMPLOYEE", isActive: true, tokenVersion: 0, mfaSecret: null, mfaPending: null,
    mfaLastStep: null, mfaPendingExpiresAt: null, mfaPendingSessionId: null, mfaAttempts: 0, mfaLockedUntil: null };
  db.state.sessions = [{ id: "session-0", userId: "user-1", challengeHash: null, revokedAt: null, expiresAt: new Date(Date.now() + 3600000) }];
  db.state.backups = [];
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("authenticator enrollment", () => {
  it("requires a password and returns a standard URI with an encrypted pending secret", async () => {
    await expect(changeMfa("user-1", "wrong", "setup", undefined, "session-0", 0)).rejects.toThrow("Incorrect password");
    const result = await setup();
    if (!("secret" in result)) throw Error("Missing setup");
    expect(new URL(result.uri!).protocol).toBe("otpauth:");
    expect(new URL(result.uri!).searchParams.get("secret")).toBe(result.secret);
    expect(db.state.user.mfaPending).not.toContain(result.secret);
    expect(await securityStatus("user-1")).toEqual({ enabled: false });
  });
  it("rejects expired, cross-session and superseded enrollments", async () => {
    const first = await setup(), second = await setup();
    if (!("secret" in first) || !("secret" in second)) throw Error("Missing setup");
    await cancelMfaSetup("user-1", "session-0", first.setupId!);
    expect(db.state.user.mfaPending).not.toBeNull();
    await expect(changeMfa("user-1", undefined, "enable", codeFor(first.secret!), "session-0", 0, first.setupId)).rejects.toThrow("Setup expired");
    await expect(changeMfa("user-1", undefined, "enable", codeFor(second.secret!), "other", 0, second.setupId)).rejects.toThrow("Setup expired");
    vi.advanceTimersByTime(600001);
    await expect(changeMfa("user-1", undefined, "enable", codeFor(second.secret!), "session-0", 0, second.setupId)).rejects.toThrow("Setup expired");
    await cancelMfaSetup("user-1", "session-0", second.setupId!);
    expect(db.state.user.mfaPending).toBeNull();
  });
  it("activates only once, rotates the token and revokes other sessions", async () => {
    db.state.sessions.push({ id: "other", userId: "user-1", challengeHash: null, revokedAt: null, expiresAt: new Date(Date.now() + 3600000) });
    const result = await enroll();
    expect(db.state.user.tokenVersion).toBe(1);
    expect(db.state.sessions[1].revokedAt).toBeInstanceOf(Date);
    expect(await securityStatus("user-1")).toEqual({ enabled: true });
    await expect(changeMfa("user-1", "password", "setup", undefined, "session-0", 1)).rejects.toThrow("already enabled");
    await expect(changeMfa("user-1", undefined, "enable", codeFor(result.secret!), "session-0", 1, result.setupId)).rejects.toThrow("Setup expired");
  });
  it("limits failed codes without activating", async () => {
    const result = await setup();
    if (!("setupId" in result)) throw Error("Missing setup");
    for (let i = 0; i < 4; i++)
      await expect(changeMfa("user-1", undefined, "enable", "invalid", "session-0", 0, result.setupId)).rejects.toThrow("Invalid");
    await expect(changeMfa("user-1", undefined, "enable", "invalid", "session-0", 0, result.setupId)).rejects.toThrow("Too many");
    expect(db.state.user.mfaSecret).toBeNull();
  });
});
describe("MFA login and disable", () => {
  it("stores only hashes and consumes a backup code once", async () => {
    const setupResult = await setup();
    if (!("secret" in setupResult)) throw Error("Missing setup");
    const enabled = await changeMfa("user-1", undefined, "enable", codeFor(setupResult.secret!), "session-0", 0, setupResult.setupId);
    if (!("backupCodes" in enabled) || !enabled.backupCodes) throw Error("Missing backup codes");
    expect(enabled.backupCodes).toHaveLength(10);
    expect(db.state.backups).toHaveLength(10);
    expect(JSON.stringify(db.state.backups)).not.toContain(enabled.backupCodes[0]);
    const login = await finishPasswordLogin({ token: jwt.sign({ ...payload, tokenVersion: 1 }, process.env.JWT_SECRET!) }, req);
    if (!("challenge" in login)) throw Error("Missing challenge");
    expect((await verifyLoginChallenge(login.challenge, enabled.backupCodes[0], true)).token).toBeTruthy();
    const second = await finishPasswordLogin({ token: jwt.sign({ ...payload, tokenVersion: 1 }, process.env.JWT_SECRET!) }, req);
    if (!("challenge" in second)) throw Error("Missing challenge");
    await expect(verifyLoginChallenge(second.challenge, enabled.backupCodes[0], true)).rejects.toThrow("Invalid backup code");
    expect(db.state.backups).toHaveLength(9);
  });
  it("challenges password login and consumes the challenge and code once", async () => {
    const plain = await finishPasswordLogin({ token: jwt.sign(payload, process.env.JWT_SECRET!) }, req);
    expect("token" in plain).toBe(true);
    const result = await enroll();
    vi.advanceTimersByTime(30000);
    const login = await finishPasswordLogin({ token: jwt.sign({ ...payload, tokenVersion: 1 }, process.env.JWT_SECRET!) }, req);
    expect("mfaRequired" in login).toBe(true);
    if (!("challenge" in login)) throw Error("Missing challenge");
    expect("token" in login).toBe(false);
    const verified = await verifyLoginChallenge(login.challenge, codeFor(result.secret!));
    expect(verified.token).toBeTruthy();
    await expect(verifyLoginChallenge(login.challenge, codeFor(result.secret!))).rejects.toThrow("Invalid or expired");
  });
  it("rejects replay and incorrect passwords when disabling", async () => {
    const result = await enroll();
    await expect(changeMfa("user-1", "password", "disable", codeFor(result.secret!), "session-0", 1)).rejects.toThrow("already used");
    await expect(changeMfa("user-1", "wrong", "disable", "123456", "session-0", 1)).rejects.toThrow("Incorrect password");
    expect(db.state.user.mfaSecret).not.toBeNull();
    vi.advanceTimersByTime(30000);
    await changeMfa("user-1", "password", "disable", codeFor(result.secret!), "session-0", 1);
    expect(db.state.user.mfaSecret).toBeNull(); expect(db.state.user.tokenVersion).toBe(2);
  });
});

describe("MFA enrollment policy", () => {
  it("allows platform accounts and entitled organization roles", () => {
    expect(canEnrollMfa("PLATFORM_SUPER_ADMIN", null)).toBe(true);
    for (const role of ["ORG_ADMIN", "EMPLOYEE"]) {
      expect(canEnrollMfa(role, { mfa: true })).toBe(true);
      expect(canEnrollMfa(role, { mfa: false })).toBe(false);
      expect(canEnrollMfa(role, null)).toBe(false);
    }
  });
});

describe("login challenge invalidation", () => {
  it("rejects expired challenges and deactivated accounts", async () => {
    const setup = await enroll();
    const login = await finishPasswordLogin({ token: jwt.sign({ ...payload, tokenVersion: 1 }, process.env.JWT_SECRET!) }, req);
    if (!("challenge" in login)) throw Error("Missing challenge");
    db.state.user.isActive = false;
    await expect(verifyLoginChallenge(login.challenge, codeFor(setup.secret!))).rejects.toThrow("Invalid or expired");
    db.state.user.isActive = true;
    vi.advanceTimersByTime(300001);
    await expect(verifyLoginChallenge(login.challenge, codeFor(setup.secret!))).rejects.toThrow("Invalid or expired");
  });
});
