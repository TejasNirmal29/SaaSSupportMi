import JWTService from "@/lib/jwt.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import AuditService from "@/utils/audit.service.mts";
import { prisma } from "@/lib/prisma.mts";
import { notifyAccountSecurity } from "./securityAlerts.mts";

/** Record a login only after the session has been fully authenticated. */
export async function logCompletedLogin(token: string, ip?: string) {
  const user = JWTService.verify(token);
  const portal = user.role === "PLATFORM_SUPER_ADMIN" ? "PLATFORM" : user.role === "EMPLOYEE" ? "AGENT_PORTAL" : "ORG_ADMIN";
  await AuditService.log({
    action: AuditAction.LOGIN, entityType: "User", entityId: user.id,
    actorName: user.name, actorType: ActorType.USER, performedByUserId: user.id,
    organizationId: user.organizationId, ipAddress: ip, detail: { portal, tokenVersion: user.tokenVersion },
  });
  // A new browser/network is a useful signal, not proof of compromise.
  if (user.sessionId) void (async () => {
    try {
      const current = await prisma.authSession.findFirst({ where: { id: user.sessionId, userId: user.id },
        select: { userAgent: true, ipAddress: true } });
      if (!current?.userAgent) return;
      const previous = await prisma.authSession.findFirst({ where: { userId: user.id, id: { not: user.sessionId }, challengeHash: null }, select: { id: true } });
      const known = await prisma.authSession.findFirst({ where: { userId: user.id, id: { not: user.sessionId }, challengeHash: null,
        userAgent: current.userAgent, ipAddress: current.ipAddress }, select: { id: true } });
      if (previous && !known) await notifyAccountSecurity(user.id, "A sign-in from a new browser or network was detected. Review Devices & Sessions if this was not you.");
    } catch { console.error("[security] Could not check sign-in activity."); }
  })();
}
