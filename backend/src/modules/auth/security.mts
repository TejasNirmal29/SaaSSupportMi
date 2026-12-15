import { matchingStep } from "./totp.mts";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma.mts";
import JWTService, { type JWTPayload } from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import BcryptService from "@/lib/brcypt.mts";
import type { Request } from "express";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const key = () => crypto.createHash("sha256").update("supportmi-mfa-v1:" + (process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET)).digest();
const challengeKey = () => crypto.createHash("sha256").update("supportmi-challenge-v1:" + process.env.JWT_SECRET).digest();
const hash = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
function encode(bytes: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; out += alphabet[(value >>> bits) & 31]; }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function encrypt(s: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(s, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(s: string) {
  const b = Buffer.from(s, "base64");
  const cipher = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString("utf8");
}
function cleanPayload(token: string): JWTPayload {
  const p = { ...JWTService.verify(token) } as JWTPayload & Record<string, unknown>;
  delete p.iat; delete p.exp; delete p.iss; delete p.aud;
  return p;
}
function agent(req: Request) {
  return (req.get("user-agent") || "Unknown device").slice(0, 300);
}
export async function finishPasswordLogin<T extends { token: string }>(result: T, req: Request) {
  const payload = cleanPayload(result.token);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: payload.id }, select: { mfaSecret: true, tokenVersion: true, isActive: true } });
  if (!user.isActive || user.tokenVersion !== payload.tokenVersion) throw new AppError("Please log in again", 401);
  const nonce = user.mfaSecret ? crypto.randomBytes(32).toString("hex") : null;
  const session = await prisma.authSession.create({ data: {
    userId: payload.id, userAgent: agent(req), ipAddress: req.ip?.slice(0, 64) || null, challengeHash: nonce ? hash(nonce) : null,
    expiresAt: new Date(Date.now() + (nonce ? 300000 : 366 * 86400000)),
  } });
  if (nonce) {
    const challenge = jwt.sign({ payload, nonce, sessionId: session.id }, challengeKey(), { audience: "supportmi-mfa", expiresIn: "5m", algorithm: "HS256" });
    return { mfaRequired: true as const, challenge };
  }
  const token = JWTService.sign({ ...payload, sessionId: session.id });
  const exp = (jwt.decode(token) as { exp: number }).exp;
  await prisma.authSession.update({ where: { id: session.id }, data: { expiresAt: new Date(exp * 1000) } });
  return { ...result, token };
}
async function consumeCode(userId: string, code: string, pending = false, errorStatus = 401) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaSecret: true, mfaPending: true, mfaLastStep: true } });
  const secret = pending ? u.mfaPending : u.mfaSecret;
  const step = secret ? matchingStep(decrypt(secret), code) : null;
  if (step === null || (u.mfaLastStep !== null && step <= u.mfaLastStep)) throw new AppError("Invalid or already used authentication code", errorStatus);
  const updated = await prisma.user.updateMany({ where: { id: userId, mfaLastStep: u.mfaLastStep, ...(pending ? { mfaPending: secret } : { mfaSecret: secret }) }, data: { mfaLastStep: step } });
  if (!updated.count) throw new AppError("Authentication code already used", errorStatus);
  return secret!;
}
export async function verifyLoginChallenge(challenge: string, code: string) {
  let data: { payload: JWTPayload; nonce: string; sessionId: string };
  try { data = jwt.verify(challenge, challengeKey(), { audience: "supportmi-mfa", algorithms: ["HS256"] }) as typeof data; }
  catch { throw new AppError("Invalid or expired challenge", 401); }
  const session = await prisma.authSession.findFirst({ where: { id: data.sessionId, userId: data.payload.id, challengeHash: hash(data.nonce), revokedAt: null, expiresAt: { gt: new Date() } } });
  const user = await prisma.user.findUnique({ where: { id: data.payload.id }, select: { isActive: true, tokenVersion: true, name: true, email: true, role: true, organizationId: true } });
  if (!session || !user?.isActive || user.tokenVersion !== data.payload.tokenVersion) throw new AppError("Invalid or expired challenge", 401);
  await consumeCode(data.payload.id, code);
  const token = JWTService.sign({ ...data.payload, sessionId: session.id });
  const exp = (jwt.decode(token) as { exp: number }).exp;
  const updated = await prisma.authSession.updateMany({ where: { id: session.id, challengeHash: hash(data.nonce), revokedAt: null }, data: { challengeHash: null, expiresAt: new Date(exp * 1000) } });
  if (!updated.count) throw new AppError("Challenge already used", 401);
  return { token, user: { ...data.payload, id: data.payload.id, name: user.name, email: user.email, role: user.role, organizationId: user.organizationId } };
}
export async function securityStatus(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaSecret: true } });
  return { enabled: !!u.mfaSecret };
}
export async function changeMfa(userId: string, password: string, action: "setup" | "enable" | "disable", code?: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true, email: true, mfaSecret: true } });
  if (!await BcryptService.comparePassword(password, u.passwordHash)) throw new AppError("Incorrect password", 403);
  if (action === "setup") {
    if (u.mfaSecret) throw new AppError("MFA is already enabled", 409);
    const secret = encode(crypto.randomBytes(20));
    await prisma.user.update({ where: { id: userId }, data: { mfaPending: encrypt(secret), mfaLastStep: null } });
    return { uri: "otpauth://totp/" + encodeURIComponent("SupportMi:" + u.email) + "?secret=" + secret + "&issuer=SupportMi" };
  }
  if (action === "enable") {
    if (u.mfaSecret) throw new AppError("MFA is already enabled", 409);
    const secret = await consumeCode(userId, code || "", true, 403);
    await prisma.user.update({ where: { id: userId }, data: { mfaSecret: secret, mfaPending: null } });
  } else {
    await consumeCode(userId, code || "", false, 403);
    await prisma.user.update({ where: { id: userId }, data: { mfaSecret: null, mfaPending: null, mfaLastStep: null } });
  }
  return { enabled: action === "enable" };
}

export async function logoutAllSessions(userId: string, password: string, code?: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId }, select: { passwordHash: true, mfaSecret: true },
  });
  if (!await BcryptService.comparePassword(password, user.passwordHash)) throw new AppError("Incorrect password", 403);
  if (user.mfaSecret) await consumeCode(userId, code || "", false, 403);
  await prisma.$transaction(async tx => {
    const updated = await tx.user.updateMany({
      where: { id: userId, passwordHash: user.passwordHash, mfaSecret: user.mfaSecret },
      data: { tokenVersion: { increment: 1 } },
    });
    if (!updated.count) throw new AppError("Security settings changed. Please try again.", 409);
    await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  });
}
