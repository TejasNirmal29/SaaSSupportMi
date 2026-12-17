import { resolveOrgPlanContext } from "@/lib/orgContext.mts";
import { matchingStep } from "./totp.mts";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma.mts";
import JWTService, { type JWTPayload } from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import BcryptService from "@/lib/brcypt.mts";
import type { Request } from "express";
import { backupCodeHash, replaceBackupCodes } from "./mfaBackup.mts";
import { notifyAccountSecurity } from "./securityAlerts.mts";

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
  const user = await prisma.user.findUniqueOrThrow({ where: { id: payload.id }, select: { mfaSecret: true, mfaReenrollmentRequired: true, tokenVersion: true, isActive: true } });
  if (!user.isActive || user.tokenVersion !== payload.tokenVersion) throw new AppError("Please log in again", 401);
  const nonce = user.mfaSecret || user.mfaReenrollmentRequired ? crypto.randomBytes(32).toString("hex") : null;
  const session = await prisma.authSession.create({ data: {
    userId: payload.id, userAgent: agent(req), ipAddress: req.ip?.slice(0, 64) || null, challengeHash: nonce ? hash(nonce) : null,
    expiresAt: new Date(Date.now() + (nonce ? 300000 : 366 * 86400000)),
  } });
  if (nonce) {
    const challenge = jwt.sign({ payload, nonce, sessionId: session.id, reenroll: user.mfaReenrollmentRequired }, challengeKey(), { audience: "supportmi-mfa", expiresIn: "5m", algorithm: "HS256" });
    if (user.mfaReenrollmentRequired) return { mfaEnrollmentRequired: true as const, challenge };
    return { mfaRequired: true as const, challenge };
  }
  const token = JWTService.sign({ ...payload, sessionId: session.id });
  const exp = (jwt.decode(token) as { exp: number }).exp;
  await prisma.authSession.update({ where: { id: session.id }, data: { expiresAt: new Date(exp * 1000) } });
  return { ...result, token };
}
type MfaUser = {
  id: string; passwordHash: string; email: string; name: string; organizationId: string | null; role: JWTPayload["role"];
  isActive: boolean; tokenVersion: number; mfaSecret: string | null; mfaPending: string | null;
  mfaLastStep: number | null; mfaPendingExpiresAt: Date | null; mfaPendingSessionId: string | null;
  mfaAttempts: number; mfaLockedUntil: Date | null;
};

const mfaSelect = {
  id: true, passwordHash: true, email: true, name: true, organizationId: true, role: true,
  isActive: true, tokenVersion: true, mfaSecret: true, mfaPending: true,
  mfaLastStep: true, mfaPendingExpiresAt: true, mfaPendingSessionId: true,
  mfaAttempts: true, mfaLockedUntil: true,
} as const;

const readMfaUser = (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, select: mfaSelect });
const snapshotWhere = (u: MfaUser) => ({
  id: u.id, isActive: true, passwordHash: u.passwordHash, tokenVersion: u.tokenVersion,
  role: u.role, organizationId: u.organizationId,
  mfaSecret: u.mfaSecret, mfaPending: u.mfaPending, mfaLastStep: u.mfaLastStep,
  mfaPendingExpiresAt: u.mfaPendingExpiresAt, mfaPendingSessionId: u.mfaPendingSessionId,
  mfaAttempts: u.mfaAttempts, mfaLockedUntil: u.mfaLockedUntil,
});
function checkLock(u: MfaUser) {
  if (u.mfaLockedUntil && u.mfaLockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((u.mfaLockedUntil.getTime() - Date.now()) / 60000);
    throw new AppError(`Too many verification attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, 429);
  }
}
async function recordFailure(u: MfaUser, message: string, status: number): Promise<never> {
  const attempts = (u.mfaLockedUntil ? 0 : u.mfaAttempts) + 1;
  const updated = await prisma.user.updateMany({
    where: snapshotWhere(u),
    data: { mfaAttempts: attempts, mfaLockedUntil: attempts >= 5 ? new Date(Date.now() + 300000) : null },
  });
  if (!updated.count) throw new AppError("Security settings changed. Please try again.", 409);
  if (attempts >= 5) throw new AppError("Too many verification attempts. Try again in 5 minutes.", 429);
  throw new AppError(message, status);
}
async function verifiedStep(u: MfaUser, code: string, pending: boolean, status: number) {
  checkLock(u);
  const secret = pending ? u.mfaPending : u.mfaSecret;
  const step = secret ? matchingStep(decrypt(secret), code) : null;
  if (step === null || (!pending && u.mfaLastStep !== null && step <= u.mfaLastStep))
    return recordFailure(u, "Invalid or already used authentication code", status);
  return step;
}
async function consumeCode(userId: string, code: string, pending = false, errorStatus = 401) {
  const u = await readMfaUser(userId);
  const step = await verifiedStep(u, code, pending, errorStatus);
  const updated = await prisma.user.updateMany({
    where: snapshotWhere(u), data: { mfaLastStep: step, mfaAttempts: 0, mfaLockedUntil: null },
  });
  if (!updated.count) throw new AppError("Authentication code already used", errorStatus);
  return pending ? u.mfaPending! : u.mfaSecret!;
}

async function readChallenge(challenge: string) {
  let data: { payload: JWTPayload; nonce: string; sessionId: string; reenroll?: boolean };
  try { data = jwt.verify(challenge, challengeKey(), { audience: "supportmi-mfa", algorithms: ["HS256"] }) as typeof data; }
  catch { throw new AppError("Invalid or expired challenge", 401); }
  if (!data.payload?.id || !data.sessionId || !data.nonce) throw new AppError("Invalid challenge", 401);
  const sessionWhere = {
    id: data.sessionId, userId: data.payload.id, challengeHash: hash(data.nonce),
    revokedAt: null, expiresAt: { gt: new Date() },
  };
  const session = await prisma.authSession.findFirst({ where: sessionWhere, select: { id: true } });
  const u = await readMfaUser(data.payload.id);
  if (!session || !u.isActive || u.tokenVersion !== data.payload.tokenVersion ||
    u.role !== data.payload.role || u.organizationId !== data.payload.organizationId)
    throw new AppError("Invalid or expired challenge", 401);
  const org = await resolveOrgPlanContext(u.organizationId);
  return { data, sessionWhere, u, org };
}

export async function verifyLoginChallenge(challenge: string, code: string, useBackup = false) {
  const { data, sessionWhere, u, org } = await readChallenge(challenge);
  if (data.reenroll || !u.mfaSecret) throw new AppError("Invalid challenge", 401);
  checkLock(u);
  const codeHash = useBackup ? backupCodeHash(code) : null;
  if (useBackup && (!codeHash || !await prisma.mfaBackupCode.findFirst({ where: { userId: u.id, codeHash }, select: { id: true } })))
    return recordFailure(u, "Invalid backup code", 401);
  const step = useBackup ? null : await verifiedStep(u, code, false, 401);
  const token = JWTService.sign({ ...data.payload, planCode: org.planCode, features: org.features, sessionId: data.sessionId });
  const exp = (jwt.decode(token) as { exp: number }).exp;
  await prisma.$transaction(async tx => {
    const userUpdate = await tx.user.updateMany({
      where: snapshotWhere(u), data: { ...(!useBackup ? { mfaLastStep: step } : {}), mfaAttempts: 0, mfaLockedUntil: null },
    });
    if (!userUpdate.count) throw new AppError("Authentication code already used", 401);
    if (useBackup && !(await tx.mfaBackupCode.deleteMany({ where: { userId: u.id, codeHash: codeHash! } })).count)
      throw new AppError("Backup code already used", 401);
    const consumed = await tx.authSession.updateMany({
      where: sessionWhere, data: { challengeHash: null, expiresAt: new Date(exp * 1000) },
    });
    if (!consumed.count) throw new AppError("Challenge already used", 401);
  });
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: u.id }, select: { role: true },
  });
  return { token, user: { ...data.payload, id: u.id, name: u.name, email: u.email, role: user.role, organizationId: u.organizationId } };
}

export async function requestMfaRecovery(challenge: string) {
  const { data, u } = await readChallenge(challenge);
  if (data.reenroll || !u.mfaSecret || !u.organizationId || u.role === "PLATFORM_SUPER_ADMIN")
    throw new AppError("Recovery unavailable. Contact support.", 403);
  const created = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${u.id} FOR UPDATE`;
    const fresh = await tx.user.findFirst({ where: { id: u.id, tokenVersion: u.tokenVersion, isActive: true,
      organizationId: u.organizationId, mfaSecret: { not: null } }, select: { id: true } });
    if (!fresh) throw new AppError("Recovery unavailable", 401);
    const existing = await tx.mfaRecoveryRequest.findFirst({ where: { userId: u.id, tokenVersion: u.tokenVersion,
      status: "pending", expiresAt: { gt: new Date() } }, select: { id: true } });
    if (existing) return false;
    await tx.mfaRecoveryRequest.create({ data: { userId: u.id, organizationId: u.organizationId!,
      tokenVersion: u.tokenVersion, expiresAt: new Date(Date.now() + 86400000) } });
    return true;
  });
  if (created) void notifyAccountSecurity(u.id, "An MFA recovery request was submitted. An administrator must verify your identity before resetting MFA.");
}

export async function reenrollment(challenge: string, code?: string, setupId?: string) {
  const { data, sessionWhere, u, org } = await readChallenge(challenge);
  // The flag is read separately so an old challenge cannot enroll after policy changes.
  const current = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { mfaReenrollmentRequired: true } });
  if (!data.reenroll || !current.mfaReenrollmentRequired || u.mfaSecret) throw new AppError("Invalid enrollment challenge", 401);
  checkLock(u);
  if (code === undefined) {
    const secret = encode(crypto.randomBytes(20));
    const encrypted = encrypt(secret);
    const updated = await prisma.user.updateMany({ where: { ...snapshotWhere(u), mfaReenrollmentRequired: true }, data: {
      mfaPending: encrypted, mfaPendingSessionId: data.sessionId, mfaPendingExpiresAt: new Date(Date.now() + 300000),
    } });
    if (!updated.count) throw new AppError("Enrollment changed. Sign in again.", 409);
    const label = encodeURIComponent("SupportMI:" + u.email);
    return { secret, uri: "otpauth://totp/" + label + "?secret=" + secret + "&issuer=SupportMI", setupId: hash(encrypted) };
  }
  if (!u.mfaPending || hash(u.mfaPending) !== setupId || u.mfaPendingSessionId !== data.sessionId ||
    !u.mfaPendingExpiresAt || u.mfaPendingExpiresAt <= new Date()) throw new AppError("Enrollment expired", 401);
  const step = await verifiedStep(u, code, true, 401);
  const token = JWTService.sign({ ...data.payload, tokenVersion: u.tokenVersion + 1,
    planCode: org.planCode, features: org.features, sessionId: data.sessionId });
  const tokenExp = (jwt.decode(token) as { exp: number }).exp;
  const codes = await prisma.$transaction(async tx => {
    const updated = await tx.user.updateMany({ where: { ...snapshotWhere(u), mfaReenrollmentRequired: true,
      mfaPendingExpiresAt: { gt: new Date() } }, data: { mfaSecret: u.mfaPending, mfaPending: null,
      mfaPendingSessionId: null, mfaPendingExpiresAt: null, mfaLastStep: step, mfaReenrollmentRequired: false,
      mfaAttempts: 0, mfaLockedUntil: null, tokenVersion: { increment: 1 } } });
    if (!updated.count) throw new AppError("Enrollment already used", 401);
    if (!(await tx.authSession.updateMany({ where: sessionWhere, data: { challengeHash: null, expiresAt: new Date(tokenExp * 1000) } })).count)
      throw new AppError("Challenge already used", 401);
    return replaceBackupCodes(tx, u.id);
  });
  void notifyAccountSecurity(u.id, "Your authenticator was enrolled after account recovery.");
  return { token, user: { ...data.payload, tokenVersion: u.tokenVersion + 1 }, backupCodes: codes };
}

export function canEnrollMfa(role: string, features: { mfa?: boolean } | null | undefined) {
  return role === "PLATFORM_SUPER_ADMIN" || features?.mfa === true;
}

export async function securityStatus(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaSecret: true } });
  return { enabled: !!u.mfaSecret };
}

/** Reauthenticate a sensitive settings change using the same MFA replay protection as login. */
export async function verifyRecoveryReauthentication(userId: string, password: string, code?: string) {
  const user = await readMfaUser(userId);
  if (!user.isActive) throw new AppError("Please sign in again", 401);
  checkLock(user);
  if (!await BcryptService.comparePassword(password, user.passwordHash))
    return recordFailure(user, "Incorrect password", 403);
  if (user.mfaSecret) await consumeCode(userId, code || "", false, 403);
  return { tokenVersion: user.tokenVersion, passwordHash: user.passwordHash, mfaSecret: user.mfaSecret };
}

export async function changeMfa(
  userId: string, password: string | undefined, action: "setup" | "enable" | "disable",
  code: string | undefined, sessionId: string, tokenVersion: number, setupId?: string,
) {
  const u = await readMfaUser(userId);
  if (!u.isActive || u.tokenVersion !== tokenVersion) throw new AppError("Please sign in again", 401);
  checkLock(u);
  if (action !== "enable" && (!password || !await BcryptService.comparePassword(password, u.passwordHash)))
    return recordFailure(u, "Incorrect password", 403);

  if (action === "setup") {
    if (u.mfaSecret) throw new AppError("MFA is already enabled", 409);
    const secret = encode(crypto.randomBytes(20));
    const expiresAt = new Date(Date.now() + 600000);
    const encrypted = encrypt(secret);
    const updated = await prisma.user.updateMany({
      where: snapshotWhere(u),
      data: { mfaPending: encrypted, mfaPendingExpiresAt: expiresAt, mfaPendingSessionId: sessionId,
        mfaAttempts: 0, mfaLockedUntil: null },
    });
    if (!updated.count) throw new AppError("Security settings changed. Please try again.", 409);
    const label = encodeURIComponent("SupportMI:" + u.email);
    return { uri: "otpauth://totp/" + label + "?secret=" + secret + "&issuer=SupportMI", secret, expiresAt, setupId: hash(encrypted) };
  }

  const pending = action === "enable";
  if (pending && (u.mfaSecret || !u.mfaPending || !setupId || hash(u.mfaPending) !== setupId || u.mfaPendingSessionId !== sessionId ||
    !u.mfaPendingExpiresAt || u.mfaPendingExpiresAt.getTime() <= Date.now()))
    throw new AppError("Setup expired or unavailable. Start setup again.", 409);
  if (!pending && !u.mfaSecret) throw new AppError("MFA is not enabled", 409);
  const step = await verifiedStep(u, code || "", pending, 403);
  const backupCodes = await prisma.$transaction(async tx => {
    const session = await tx.authSession.findFirst({
      where: { id: sessionId, userId, revokedAt: null, challengeHash: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!session) throw new AppError("Please sign in again", 401);
    const updated = await tx.user.updateMany({
      where: { ...snapshotWhere(u), ...(pending ? { mfaPendingExpiresAt: { gt: new Date() } } : {}) },
      data: {
        mfaSecret: pending ? u.mfaPending : null, mfaPending: null, mfaPendingExpiresAt: null,
        mfaPendingSessionId: null, mfaLastStep: pending ? step : null,
        mfaAttempts: 0, mfaLockedUntil: null, tokenVersion: { increment: 1 },
      },
    });
    if (!updated.count) throw new AppError("Security settings changed. Please try again.", 409);
    await tx.authSession.updateMany({
      where: { userId, id: { not: sessionId }, revokedAt: null }, data: { revokedAt: new Date() },
    });
    if (pending) return replaceBackupCodes(tx, userId);
    await tx.mfaBackupCode.deleteMany({ where: { userId } });
    return undefined;
  });
  void notifyAccountSecurity(userId, pending ? "Your authenticator was enabled." : "Your authenticator was disabled.");
  return { enabled: pending, tokenVersion: tokenVersion + 1, backupCodes };
}

export async function regenerateBackupCodes(userId: string, sessionId: string, password: string, code: string) {
  const proof = await verifyRecoveryReauthentication(userId, password, code);
  if (!proof.mfaSecret) throw new AppError("MFA is not enabled", 409);
  const codes = await prisma.$transaction(async tx => {
    const updated = await tx.user.updateMany({ where: { id: userId, isActive: true, tokenVersion: proof.tokenVersion,
      passwordHash: proof.passwordHash, mfaSecret: proof.mfaSecret }, data: { mfaAttempts: 0 } });
    if (!updated.count || !await tx.authSession.findFirst({ where: { id: sessionId, userId, revokedAt: null,
      challengeHash: null, expiresAt: { gt: new Date() } }, select: { id: true } })) throw new AppError("Please sign in again", 401);
    return replaceBackupCodes(tx, userId);
  });
  void notifyAccountSecurity(userId, "Your MFA backup codes were regenerated.");
  return codes;
}

export async function cancelMfaSetup(userId: string, sessionId: string, setupId: string) {
  const u = await readMfaUser(userId);
  if (!u.mfaPending || hash(u.mfaPending) !== setupId) return;
  await prisma.user.updateMany({
    where: { id: userId, mfaSecret: null, mfaPending: u.mfaPending, mfaPendingSessionId: sessionId },
    data: { mfaPending: null, mfaPendingExpiresAt: null, mfaPendingSessionId: null },
  });
}

export function refreshMfaToken(user: JWTPayload, tokenVersion: number) {
  const payload = { ...user, tokenVersion } as JWTPayload & Record<string, unknown>;
  delete payload.iat; delete payload.exp; delete payload.iss; delete payload.aud;
  return JWTService.sign(payload);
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
