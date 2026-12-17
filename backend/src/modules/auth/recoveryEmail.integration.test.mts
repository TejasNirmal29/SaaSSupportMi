import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import BcryptService from "@/lib/brcypt.mts";
import auth from "@/middlewares/authMiddleware.mts";
import { globalErrorHandler } from "@/middlewares/error.middleware.mts";
import MailService from "@/utils/mailer.mts";
import authRouter from "./router.mts";

function codeFor(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of secret) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

describe("recovery email security", () => {
  const suffix = randomUUID(), email = `user-${suffix}@example.test`, password = "Example123!";
  const orgIds: string[] = [];
  let planId = "", server: Server, base = "";
  async function call(path: string, body?: object, token?: string) {
    const response = await fetch(base + path, { method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() as any };
  }
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) throw Error("Integration database mismatch");
    vi.stubEnv("RECOVERY_EMAIL_OTP_SECRET", "test-recovery-secret-".repeat(4));
    vi.spyOn(MailService, "sendSecurityAlert").mockResolvedValue(undefined);
    const plan = await prisma.plan.create({ data: { code: `REC-${suffix}`, name: "Recovery test", featureMfa: true } });
    planId = plan.id;
    const hash = await BcryptService.hashPassword(password);
    for (let i = 0; i < 2; i++) {
      const org = await prisma.organization.create({ data: { name: `Recovery ${i}`, slug: `recovery-${suffix}-${i}`, planId, monthKey: 202612 } });
      orgIds.push(org.id);
      await prisma.user.create({ data: { name: "Test user", email, phone: `900000000${i}`, role: "EMPLOYEE", organizationId: org.id, passwordHash: hash } });
    }
    const app = express(); app.use(express.json()); app.use("/auth", authRouter);
    app.get("/protected", auth, (req, res) => res.json({ organizationId: req.user.organizationId }));
    app.use(globalErrorHandler);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No test server");
    base = `http://127.0.0.1:${address.port}`;
  });
  afterAll(async () => {
    server?.close();
    if (orgIds.length) await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    vi.restoreAllMocks(); vi.unstubAllEnvs();
  });
  it("binds verification to the session, consumes once and preserves MFA after reset", async () => {
    const sendCode = vi.spyOn(MailService, "sendRecoveryEmailCode").mockResolvedValue(undefined);
    vi.spyOn(MailService, "sendRecoveryEmailChanged").mockResolvedValue(undefined);
    const sendReset = vi.spyOn(MailService, "sendPasswordReset").mockResolvedValue(undefined);
    const login = (i: number) => call("/auth/org/login", { email, password, orgSlug: `recovery-${suffix}-${i}` });
    const token = (await login(0)).body.data.token;
    const other = (await login(1)).body.data.token;
    const second = (await login(0)).body.data.token;
    const backup = `backup-${suffix}@example.test`;
    expect((await call("/auth/security/recovery")).status).toBe(401);
    expect((await call("/auth/security/recovery/request", { email, password }, token)).status).toBe(400);
    const request = await call("/auth/security/recovery/request", { email: backup, password }, token);
    expect(request.status).toBe(200);
    expect(request.body.data.code).toBeUndefined();
    const challengeId = request.body.data.challengeId, code = sendCode.mock.calls[0][1];
    expect((await call("/auth/security/recovery/request", { email: backup, password }, token)).status).toBe(429);
    for (const wrongToken of [other, second])
      expect((await call("/auth/security/recovery/verify", { challengeId, code }, wrongToken)).status).toBe(400);
    expect((await call("/auth/security/recovery/verify", { challengeId, code: "000000" }, token)).status).toBe(400);
    const attempts = await Promise.all([1, 2].map(() => call("/auth/security/recovery/verify", { challengeId, code }, token)));
    expect(attempts.map(a => a.status).sort()).toEqual([200, 400]);
    const setup = await call("/auth/security/mfa", { action: "setup", password }, token);
    const enabled = await call("/auth/security/mfa", { action: "enable", setupId: setup.body.data.setupId,
      code: codeFor(setup.body.data.secret) }, token);
    expect(enabled.status).toBe(200);
    const currentToken = enabled.body.data.token;
    expect((await call("/protected", undefined, currentToken)).status).toBe(200);
    const unknown = await call("/auth/forgot-password", { email: `unknown-${suffix}@example.test` });
    const primary = await call("/auth/forgot-password", { email });
    expect(primary.status).toBe(200);
    expect(primary.body).toEqual(unknown.body);
    expect(sendReset).toHaveBeenCalledTimes(2);
    expect(sendReset.mock.calls.every(([to]) => to === email)).toBe(true);
    sendReset.mockClear();
    const recovery = await call("/auth/forgot-password", { email: backup });
    expect(recovery.status).toBe(200);
    expect(recovery.body).toEqual(unknown.body);
    expect(sendReset).toHaveBeenCalledTimes(1);
    expect(sendReset.mock.calls[0][0]).toBe(backup);
    const resetToken = new URL(sendReset.mock.calls[0][2]).searchParams.get("token");
    expect((await call("/auth/reset-password", { token: resetToken, password: "NewPassword123!" })).status).toBe(200);
    expect((await call("/protected", undefined, currentToken)).status).toBe(401);
    expect((await call("/auth/reset-password", { token: resetToken, password: "Another123!" })).status).toBe(401);
    const relogin = await call("/auth/org/login", { email, password: "NewPassword123!", orgSlug: `recovery-${suffix}-0` });
    expect(relogin.body.data.mfaRequired).toBe(true);
    expect((await call("/protected", undefined, other)).status).toBe(200);
  }, 30000);
});
