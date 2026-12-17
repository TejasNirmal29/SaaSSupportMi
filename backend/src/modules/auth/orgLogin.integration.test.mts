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

function codeFor(secret: string, time = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of secret) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

describe("email organization login", () => {
  const suffix = randomUUID();
  const email = `multi-${suffix}@example.test`;
  const password = "Example123!";
  const orgIds: string[] = [], userIds: string[] = [];
  let planId = "", platformId = "", server: Server, base = "";
  const call = async (path: string, body?: object, token?: string) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() as any };
  };
  beforeAll(async () => {
    vi.spyOn(MailService, "sendSecurityAlert").mockResolvedValue(undefined);
    if (process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) throw Error("Integration database mismatch");
    const plan = await prisma.plan.create({ data: { code: `LOGIN-${suffix}`, name: "Login test", featureMfa: true } });
    planId = plan.id;
    const hash = await BcryptService.hashPassword(password);
    const otherHash = await BcryptService.hashPassword("Different123!");
    for (let i = 0; i < 4; i++) {
      const org = await prisma.organization.create({ data: { name: `Company ${i}`, slug: `login-${suffix}-${i}`,
        planId, monthKey: 202612, ...(i === 3 ? { status: "SUSPENDED" } : {}) } });
      orgIds.push(org.id);
      const user = await prisma.user.create({ data: { name: `User ${i}`, email, phone: String(9000000000 + i),
        organizationId: org.id, role: "EMPLOYEE", passwordHash: i === 2 ? otherHash : hash } });
      userIds.push(user.id);
    }
    const platform = await prisma.user.create({ data: { name: "Platform operator", email: `platform-${suffix}@example.test`,
      phone: "9000000010", role: "PLATFORM_SUPER_ADMIN", organizationId: null, passwordHash: hash } });
    platformId = platform.id;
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
    if (userIds.length || platformId) await prisma.user.deleteMany({ where: { id: { in: [...userIds, ...(platformId ? [platformId] : [])] } } });
    if (orgIds.length) await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    vi.restoreAllMocks();
  });
  it("selects only matching active organizations and prevents replay and cross-tenant access", async () => {
    const login = await call("/auth/org/login", { email, password });
    expect(login.status).toBe(200);
    const { challenge, organizations } = login.body.data;
    expect(organizations.map((o: any) => o.userId).sort()).toEqual(userIds.slice(0, 2).sort());
    expect((await call("/auth/org/select", { challenge: challenge + "x", userId: userIds[0] })).status).toBe(401);
    expect((await call("/auth/org/select", { challenge, userId: userIds[2] })).status).toBe(401);
    const selected = await call("/auth/org/select", { challenge, userId: userIds[1] });
    expect(selected.status).toBe(200);
    const token = selected.body.data.token;
    expect((await call("/protected", undefined, token)).body.organizationId).toBe(orgIds[1]);
    expect((await call("/auth/org/select", { challenge, userId: userIds[0] })).status).toBe(401);
    expect((await call("/auth/security/logout", {}, token)).status).toBe(200);
    expect((await call("/protected", undefined, token)).status).toBe(401);
  });
  it("logs in directly with a distinct password and rejects invalid credentials", async () => {
    const login = await call("/auth/org/login", { email, password: "Different123!" });
    expect(login.body.data.user.organizationId).toBe(orgIds[2]);
    expect((await call("/auth/org/login", { email, password: "wrong123" })).status).toBe(401);
    await prisma.user.update({ where: { id: userIds[2] }, data: { isActive: false } });
    expect((await call("/auth/org/login", { email, password: "Different123!" })).status).toBe(401);
  });
  it("keeps the dedicated platform and legacy organization login routes available", async () => {
    const platform = await call("/auth/platform/login", { email: `platform-${suffix}@example.test`, password });
    expect(platform.body.data.user.role).toBe("PLATFORM_SUPER_ADMIN");
    expect((await call("/auth/org/login", { email: `platform-${suffix}@example.test`, password })).status).toBe(401);
    const legacy = await call("/auth/org/login", { email, password, orgSlug: `login-${suffix}-0` });
    expect(legacy.body.data.user.organizationId).toBe(orgIds[0]);
  });
  it("sends account-specific reset links with a generic response", async () => {
    const send = vi.spyOn(MailService, "sendPasswordReset").mockResolvedValue(undefined);
    const result = await call("/auth/forgot-password", { email });
    expect(result.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    const links = send.mock.calls.map(c => c[2]);
    expect(new Set(links).size).toBe(2);
    const unknown = await call("/auth/forgot-password", { email: `unknown-${suffix}@example.test` });
    expect(unknown.body.message).toBe(result.body.message);
  });
  it("requires MFA for the selected account before issuing a session", async () => {
    const legacy = await call("/auth/org/login", { email, password, orgSlug: `login-${suffix}-0` });
    const token = legacy.body.data.token;
    const setup = await call("/auth/security/mfa", { action: "setup", password }, token);
    const { secret, setupId } = setup.body.data;
    expect((await call("/auth/security/mfa", { action: "enable", setupId, code: codeFor(secret) }, token)).status).toBe(200);
    const login = await call("/auth/org/login", { email, password });
    const selected = await call("/auth/org/select", { challenge: login.body.data.challenge, userId: userIds[0] });
    expect(selected.body.data.mfaRequired).toBe(true);
    expect(selected.body.data.token).toBeUndefined();
    const proof = { challenge: selected.body.data.challenge, code: codeFor(secret, Date.now() + 30000) };
    const verified = await call("/auth/security/verify", proof);
    expect(verified.status).toBe(200);
    expect((await call("/protected", undefined, verified.body.data.token)).body.organizationId).toBe(orgIds[0]);
    expect((await call("/auth/security/verify", proof)).status).toBe(401);
  });
});
