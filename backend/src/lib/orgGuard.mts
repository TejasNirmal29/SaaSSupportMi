import { AppError } from "@/middlewares/error.middleware.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import type { JWTPayload } from "@/lib/jwt.mts";

/** Resolve org id from JWT actor; throws if missing (platform SA must not use tenant APIs). */
export function actorOrgId(actor: JWTPayload): string {
  return requireOrganizationId(actor.organizationId);
}

/**
 * Ensure a tenant row belongs to the actor's organization.
 * Returns 404 (not 403) to avoid leaking existence across tenants.
 */
export function assertOrgOwnership(
  entityOrganizationId: string | null | undefined,
  actor: JWTPayload,
): string {
  const orgId = actorOrgId(actor);
  if (!entityOrganizationId || entityOrganizationId !== orgId) {
    throw new AppError("Resource not found", 404);
  }
  return orgId;
}
