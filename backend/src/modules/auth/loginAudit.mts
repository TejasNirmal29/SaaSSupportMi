import JWTService from "@/lib/jwt.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import AuditService from "@/utils/audit.service.mts";

/** Record a login only after the session has been fully authenticated. */
export async function logCompletedLogin(token: string, ip?: string) {
  const user = JWTService.verify(token);
  const portal = user.role === "PLATFORM_SUPER_ADMIN" ? "PLATFORM" : user.role === "EMPLOYEE" ? "AGENT_PORTAL" : "ORG_ADMIN";
  await AuditService.log({
    action: AuditAction.LOGIN, entityType: "User", entityId: user.id,
    actorName: user.name, actorType: ActorType.USER, performedByUserId: user.id,
    organizationId: user.organizationId, ipAddress: ip, detail: { portal, tokenVersion: user.tokenVersion },
  });
}
