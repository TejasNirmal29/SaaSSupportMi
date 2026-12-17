import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { verifyRecoveryReauthentication } from "./security.mts";
import { notifyAccountSecurity } from "./securityAlerts.mts";

export async function listMfaRecoveryRequests(organizationId: string) {
  return prisma.mfaRecoveryRequest.findMany({ where: { organizationId, status: "pending", expiresAt: { gt: new Date() },
    user: { organizationId, isActive: true } }, orderBy: { createdAt: "desc" }, take: 100,
    select: { id: true, createdAt: true, expiresAt: true, user: { select: { name: true, email: true } } } });
}

/** The caller must be a current organization system administrator. Identity verification happens independently. */
export async function approveMfaRecovery(organizationId: string, adminId: string, sessionId: string, requestId: string,
  password: string, code: string, verificationRef: string) {
  const admin = await prisma.user.findFirst({ where: { id: adminId, organizationId, role: "ORG_ADMIN", isSystemAdmin: true,
    isActive: true }, select: { mfaSecret: true } });
  if (!admin?.mfaSecret) throw new AppError("Administrator MFA is required for recovery approval", 403);
  const proof = await verifyRecoveryReauthentication(adminId, password, code);
  if (!proof.mfaSecret) throw new AppError("Administrator MFA is required for recovery approval", 403);
  const targetId = await prisma.$transaction(async tx => {
    const actor = await tx.user.findFirst({ where: { id: adminId, organizationId, role: "ORG_ADMIN", isSystemAdmin: true,
      isActive: true, passwordHash: proof.passwordHash, tokenVersion: proof.tokenVersion, mfaSecret: proof.mfaSecret }, select: { id: true } });
    if (!actor) throw new AppError("Administrator security settings changed", 409);
    if (!await tx.authSession.findFirst({ where: { id: sessionId, userId: adminId, revokedAt: null,
      challengeHash: null, expiresAt: { gt: new Date() } }, select: { id: true } }))
      throw new AppError("Please sign in again", 401);
    const request = await tx.mfaRecoveryRequest.findFirst({ where: { id: requestId, organizationId,
      status: "pending", expiresAt: { gt: new Date() }, userId: { not: adminId } } });
    if (!request) throw new AppError("Recovery request unavailable", 404);
    const updated = await tx.user.updateMany({ where: { id: request.userId, organizationId, isActive: true,
      role: { in: ["ORG_ADMIN", "EMPLOYEE"] }, tokenVersion: request.tokenVersion, mfaSecret: { not: null } }, data: {
      mfaSecret: null, mfaPending: null, mfaPendingSessionId: null, mfaPendingExpiresAt: null, mfaLastStep: null,
      mfaAttempts: 0, mfaLockedUntil: null, mfaReenrollmentRequired: true, tokenVersion: { increment: 1 },
    } });
    if (!updated.count) throw new AppError("Account security settings changed", 409);
    if (!(await tx.mfaRecoveryRequest.updateMany({ where: { id: request.id, status: "pending", expiresAt: { gt: new Date() } },
      data: { status: "approved", approvedBy: adminId, verificationRef, resolvedAt: new Date() } })).count)
      throw new AppError("Recovery request already resolved", 409);
    await tx.mfaBackupCode.deleteMany({ where: { userId: request.userId } });
    await tx.authSession.updateMany({ where: { userId: request.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return request.userId;
  });
  void notifyAccountSecurity(targetId, "An authorized administrator approved an MFA reset. All sessions were signed out. Enroll a new authenticator at your next sign-in.");
}
