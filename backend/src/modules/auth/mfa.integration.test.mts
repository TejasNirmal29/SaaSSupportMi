import { globalErrorHandler } from "@/middlewares/error.middleware.mts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import crypto, { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import BcryptService from "@/lib/brcypt.mts";
import JWTService, { type JWTPayload } from "@/lib/jwt.mts";
import { securityRouter } from "./security.router.mts";
import { finishPasswordLogin } from "./security.mts";
import MailService from "@/utils/mailer.mts";
import { approveMfaRecovery, listMfaRecoveryRequests } from "./mfaRecovery.mts";

function codeFor(secret: string, time = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of secret) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const digest = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

describe("MFA security with isolated PostgreSQL", () => {
  const suffix = randomUUID();
  const password = "Test-password-123!";
  const accounts: { id: string; payload: JWTPayload; token: string }[] = [];
  let planId: string, orgId: string, server: Server, base: string;
  const call = async (path: string, body?: unknown, token?: string) => {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() as any };
  };
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) throw Error("Integration database mismatch");
    vi.spyOn(MailService, "sendSecurityAlert").mockResolvedValue(undefined);
    const plan = await prisma.plan.create({ data: { code: "MFA-" + suffix, name: "MFA test", featureMfa: true } });
    planId = plan.id;
    const org = await prisma.organization.create({ data: { name: "MFA test", slug: "mfa-" + suffix, planId, monthKey: 202612 } });
    orgId = org.id;
    const passwordHash = await BcryptService.hashPassword(password);
    for (const role of ["PLATFORM_SUPER_ADMIN", "ORG_ADMIN", "EMPLOYEE"] as const) {
      const organizationId = role === "PLATFORM_SUPER_ADMIN" ? null : orgId;
      const user = await prisma.user.create({ data: {
        name: role, email: role + "-" + suffix + "@example.test", phone: String(9000000000 + accounts.length),
        passwordHash, role, organizationId,
      } });
      const session = await prisma.authSession.create({ data: {
        userId: user.id, expiresAt: new Date(Date.now() + 3600000),
      } });
      const payload: JWTPayload = {
        id: user.id, name: user.name, role, organizationId, sessionId: session.id, tokenVersion: 0,
        isSystemAdmin: false, superAdminLevel: null, planCode: null, features: null,
        orgRoleId: null, orgRoleName: null, orgRoleSlug: null, permissions: [], ticketVisibility: null,
      };
      accounts.push({ id: user.id, payload, token: JWTService.sign(payload) });
    }
    const app = express(); app.use(express.json()); app.use("/security", securityRouter); app.use(globalErrorHandler);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No test server");
    base = "http://127.0.0.1:" + address.port + "/security";
  });
  afterAll(async () => {
    server?.close();
    if (accounts.length) await prisma.user.deleteMany({ where: { id: { in: accounts.map(a => a.id) } } });
    if (orgId) await prisma.organization.deleteMany({ where: { id: orgId } });
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    vi.restoreAllMocks();
  });
  it("enrolls, challenges and disables each supported role", async () => {
    for (const account of accounts) {
      const status = await call("/", undefined, account.token);
      expect(status.body.data).toMatchObject({ enabled: false, canSetup: true });
      const setup = await call("/mfa", { action: "setup", password }, account.token);
      expect(setup.status).toBe(200);
      const { secret, setupId } = setup.body.data;
      const enable = await call("/mfa", { action: "enable", setupId, code: codeFor(secret) }, account.token);
      expect(enable.status).toBe(200);
      const token = enable.body.data.token;
      expect((await call("/", undefined, account.token)).status).toBe(401);
      const login = await finishPasswordLogin({ token: JWTService.sign({ ...account.payload, tokenVersion: 1 }) },
        { get: () => "test", ip: "127.0.0.1" } as any);
      expect("mfaRequired" in login).toBe(true);
      const disable = await call("/mfa", {
        action: "disable", password, code: codeFor(secret, Date.now() + 30000),
      }, token);
      expect(disable.status).toBe(200);
      account.token = disable.body.data.token;
      expect((await call("/", undefined, account.token)).body.data.enabled).toBe(false);
    }
  });
  it("completes a single-use login challenge and rejects replay", async () => {
    const account = accounts[0];
    expect((await call("/", undefined, account.token)).status).toBe(200);
    const setup = await call("/mfa", { action: "setup", password }, account.token);
    const { secret, setupId } = setup.body.data;
    const enable = await call("/mfa", { action: "enable", setupId, code: codeFor(secret) }, account.token);
    expect(enable.status).toBe(200);
    const login = await finishPasswordLogin({ token: JWTService.sign({ ...account.payload, tokenVersion: 3 }) },
      { get: () => "test", ip: "127.0.0.1" } as any);
    if (!("challenge" in login)) throw Error("Expected MFA challenge");
    const body = { challenge: login.challenge, code: codeFor(secret, Date.now() + 30000) };
    const verified = await call("/verify", body);
    expect(verified.status).toBe(200);
    expect((await call("/", undefined, verified.body.data.token)).status).toBe(200);
    expect((await call("/verify", body)).status).toBe(401);
  });
  it("enforces organization plan entitlement on setup", async () => {
    try {
      await prisma.plan.update({ where: { id: planId }, data: { featureMfa: false } });
      const account = accounts[1];
      expect((await call("/", undefined, account.token)).body.data.canSetup).toBe(false);
      expect((await call("/mfa", { action: "setup", password }, account.token)).status).toBe(403);
    } finally {
      await prisma.plan.update({ where: { id: planId }, data: { featureMfa: true } });
    }
  });
  it("requires independent admin approval and re-enrollment after lost MFA", async () => {
    const admin = accounts[1], target = accounts[2];
    await prisma.user.update({ where: { id: admin.id }, data: { isSystemAdmin: true } });
    async function enable(account: typeof admin) {
      const setup = await call("/mfa", { action: "setup", password }, account.token);
      expect(setup.status).toBe(200);
      const { secret, setupId } = setup.body.data;
      const result = await call("/mfa", { action: "enable", setupId, code: codeFor(secret) }, account.token);
      expect(result.status).toBe(200);
      account.token = result.body.data.token;
      return { secret, codes: result.body.data.backupCodes as string[] };
    }
    const adminMfa = await enable(admin);
    const targetMfa = await enable(target);
    expect(targetMfa.codes).toHaveLength(10);
    async function login(account: typeof admin) {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: account.id }, select: { tokenVersion: true } });
      return finishPasswordLogin({ token: JWTService.sign({ ...account.payload, tokenVersion: user.tokenVersion }) },
        { get: () => "test", ip: "127.0.0.1" } as any);
    }
    const first = await login(target);
    if (!("challenge" in first)) throw Error("Missing challenge");
    expect((await call("/verify", { challenge: first.challenge, backupCode: targetMfa.codes[0] })).status).toBe(200);
    const lost = await login(target);
    if (!("challenge" in lost)) throw Error("Missing challenge");
    expect((await call("/verify", { challenge: lost.challenge, backupCode: targetMfa.codes[0] })).status).toBe(401);
    expect((await call("/mfa-recovery/request", { challenge: lost.challenge })).status).toBe(200);
    expect((await call("/mfa-recovery/requests", undefined, target.token)).status).toBe(403);
    const list = await call("/mfa-recovery/requests", undefined, admin.token);
    expect(list.status).toBe(200);
    const request = list.body.data.find((r: any) => r.user.name === "EMPLOYEE");
    expect(request).toBeTruthy();
    expect(await listMfaRecoveryRequests("another-organization")).toEqual([]);
    await expect(approveMfaRecovery("another-organization", admin.id, "other-session", request.id,
      password, "000000", "CASE-123")).rejects.toThrow("Administrator MFA is required");
    const approval = await call(`/mfa-recovery/requests/${request.id}/approve`, { password,
      code: codeFor(adminMfa.secret, Date.now() + 30000), identityVerified: true, verificationRef: "CASE-123" }, admin.token);
    expect(approval.status).toBe(200);
    expect((await call("/", undefined, target.token)).status).toBe(401);
    const next = await login(target);
    expect("mfaEnrollmentRequired" in next).toBe(true);
    if (!("challenge" in next)) throw Error("Missing enrollment challenge");
    expect((await call("/verify", { challenge: next.challenge, backupCode: targetMfa.codes[1] })).status).toBe(401);
    const setup = await call("/mfa-recovery/enroll", { challenge: next.challenge });
    expect(setup.status).toBe(200);
    const enrolled = await call("/mfa-recovery/enroll", { challenge: next.challenge, setupId: setup.body.data.setupId,
      code: codeFor(setup.body.data.secret) });
    expect(enrolled.status).toBe(200);
    expect(enrolled.body.data.backupCodes).toHaveLength(10);
    expect((await call("/", undefined, enrolled.body.data.token)).status).toBe(200);
    expect((await call("/mfa-recovery/enroll", { challenge: next.challenge })).status).toBe(401);
  }, 30000);
});
