import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import type { Prisma } from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import MailService from "@/utils/mailer.mts";
import { verifyRecoveryReauthentication } from "./security.mts";

const MINUTE = 60_000;
const COOLDOWN = 30_000;
const TTL = 10 * MINUTE;
const MAX_ATTEMPTS = 5;

function hashCode(id: string, userId: string, email: string, code: string) {
  const secret = process.env.RECOVERY_EMAIL_OTP_SECRET;
  if (!secret || secret.length < 32) throw new AppError("Recovery email is not configured. Contact support.", 503);
  return createHmac("sha256", secret).update(JSON.stringify([id, userId, email, code])).digest("hex");
}

async function lockUser(tx: Prisma.TransactionClient, userId: string, organizationId: string) {
  await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${userId} AND "organizationId" = ${organizationId} FOR UPDATE`;
  const user = await tx.user.findFirst({ where: { id: userId, organizationId, isActive: true,
    role: { in: ["ORG_ADMIN", "EMPLOYEE"] }, organization: { status: { not: "SUSPENDED" } } },
    select: { id: true, email: true, role: true, tokenVersion: true, passwordHash: true,
      mfaSecret: true, recoveryEmail: true, recoveryEmailVerifiedAt: true } });
  if (!user) throw new AppError("Account unavailable", 403);
  return user;
}

async function checkSession(tx: Prisma.TransactionClient, userId: string, sessionId: string) {
  const session = await tx.authSession.findFirst({ where: { id: sessionId, userId, revokedAt: null,
    challengeHash: null, expiresAt: { gt: new Date() } }, select: { id: true } });
  if (!session) throw new AppError("Please sign in again", 401);
}

export async function recoveryStatus(userId: string, organizationId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId, isActive: true,
    role: { in: ["ORG_ADMIN", "EMPLOYEE"] } }, select: {
      email: true, role: true, recoveryEmail: true, recoveryEmailVerifiedAt: true, mfaSecret: true,
      organization: { select: { settings: true } } } });
  if (!user) throw new AppError("Account unavailable", 403);
  const settings = user.organization?.settings as { security?: { recoveryEmailRequiredForAdmins?: unknown } } | null;
  return { primaryEmail: user.email, recoveryEmail: user.recoveryEmail,
    verified: Boolean(user.recoveryEmail && user.recoveryEmailVerifiedAt), mfaEnabled: Boolean(user.mfaSecret),
    adminReminder: user.role === "ORG_ADMIN" && settings?.security?.recoveryEmailRequiredForAdmins === true };
}

export async function requestRecoveryEmail(userId: string, organizationId: string, sessionId: string,
  email: string, password: string, mfaCode?: string) {
  const targetEmail = email.trim().toLowerCase();
  const id = randomUUID();
  const code = String(randomInt(100000, 1000000));
  const codeHash = hashCode(id, userId, targetEmail, code);
  const proof = await verifyRecoveryReauthentication(userId, password, mfaCode);
  const expiresAt = new Date(Date.now() + TTL);
  await prisma.$transaction(async tx => {
    const user = await lockUser(tx, userId, organizationId);
    await checkSession(tx, userId, sessionId);
    if (user.tokenVersion !== proof.tokenVersion || user.passwordHash !== proof.passwordHash || user.mfaSecret !== proof.mfaSecret)
      throw new AppError("Security settings changed. Sign in again.", 409);
    if (user.email.trim().toLowerCase() === targetEmail) throw new AppError("Recovery email must differ from your login email", 400);
    if (user.recoveryEmail === targetEmail && user.recoveryEmailVerifiedAt) throw new AppError("This recovery email is already verified", 400);
    const recent = await tx.recoveryEmailChallenge.findMany({ where: { userId, createdAt: { gt: new Date(Date.now() - TTL) } },
      orderBy: { createdAt: "desc" }, select: { createdAt: true }, take: 3 });
    if (recent.length >= 3 || (recent[0] && Date.now() - recent[0].createdAt.getTime() < COOLDOWN))
      throw new AppError("Please wait before requesting another code", 429);
    await tx.recoveryEmailChallenge.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.recoveryEmailChallenge.create({ data: { id, userId, sessionId, tokenVersion: user.tokenVersion,
      targetEmail, codeHash, expiresAt } });
  });
  try { await MailService.sendRecoveryEmailCode(targetEmail, code); }
  catch {
    await prisma.recoveryEmailChallenge.updateMany({ where: { id, userId }, data: { consumedAt: new Date() } });
    throw new AppError("Could not send the verification email. Please try again later.", 503);
  }
  return { challengeId: id, expiresAt, resendAfterSeconds: COOLDOWN / 1000 };
}

export async function verifyRecoveryEmail(userId: string, organizationId: string, sessionId: string,
  challengeId: string, code: string) {
  const result = await prisma.$transaction(async tx => {
    const user = await lockUser(tx, userId, organizationId);
    await checkSession(tx, userId, sessionId);
    const challenge = await tx.recoveryEmailChallenge.findFirst({ where: { id: challengeId, userId, sessionId,
      tokenVersion: user.tokenVersion, consumedAt: null, expiresAt: { gt: new Date() } } });
    if (!challenge || challenge.attempts >= MAX_ATTEMPTS) return { ok: false, error: "Code expired or unavailable. Request a new code.", status: 400 } as const;
    if (challenge.targetEmail === user.email.trim().toLowerCase())
      return { ok: false, error: "Recovery email must differ from your login email", status: 400 } as const;
    const actual = Buffer.from(hashCode(challenge.id, userId, challenge.targetEmail, code), "hex");
    const expected = Buffer.from(challenge.codeHash, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      await tx.recoveryEmailChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 },
        ...(challenge.attempts + 1 >= MAX_ATTEMPTS ? { consumedAt: new Date() } : {}) } });
      return { ok: false, error: "Invalid verification code", status: 400 } as const;
    }
    await tx.recoveryEmailChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    await tx.user.update({ where: { id: userId }, data: { recoveryEmail: challenge.targetEmail,
      recoveryEmailVerifiedAt: new Date(), recoveryEmailVersion: { increment: 1 } } });
    return { ok: true, previous: user.recoveryEmail, primary: user.email, email: challenge.targetEmail } as const;
  });
  if (!result.ok) throw new AppError(result.error, result.status);
  const recipients = [...new Set([result.primary, result.previous, result.email].filter((v): v is string => Boolean(v)))];
  await Promise.allSettled(recipients.map(email => MailService.sendRecoveryEmailChanged(email)));
  return { verified: true, recoveryEmail: result.email };
}
