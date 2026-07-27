// src/utils/audit.service.mts
import { AuditAction, ActorType, Prisma } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";

// ─── Input ────────────────────────────────────────────────────────────────────

export interface AuditLogInput {
  action: AuditAction;
  entityType: string;
  entityId: string;
  actorName: string;
  actorType: ActorType;
  performedByUserId?: string;
  organizationId?: string | null;
  detail?: Record<string, unknown>;
  ipAddress?: string;
  ticketId?: string;
}

// ─── Serialization ────────────────────────────────────────────────────────────

function toJsonObject(
  value: Record<string, unknown> | undefined,
): Prisma.InputJsonObject {
  if (!value) return {};
  const replacer = (_key: string, v: unknown) => {
    if (v === undefined) return null;
    if (v instanceof Date) return v.toISOString();
    return v;
  };
  return JSON.parse(JSON.stringify(value, replacer)) as Prisma.InputJsonObject;
}

// ─── Error serialization ──────────────────────────────────────────────────────

function serializeError(err: unknown): string {
  if (err instanceof Error) {
    return JSON.stringify({
      message: err.message,
      name: err.name,
      stack: err.stack,
    });
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

// ─── Service ──────────────────────────────────────────────────────────────────

class AuditService {
  static async log(input: AuditLogInput): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          actorName: input.actorName,
          actorType: input.actorType,
          performedByUserId: input.performedByUserId ?? null,
          organizationId: input.organizationId ?? null,
          detail: toJsonObject(input.detail),
          ipAddress: input.ipAddress ?? null,
          ticketId: input.ticketId ?? null,
        },
      });
    } catch (err) {
      process.stderr.write(
        `[AuditService] Failed to write audit log: ${JSON.stringify({
          action: input.action,
          entityId: input.entityId,
          error: serializeError(err),
        })}\n`,
      );
    }
  }
}

export default AuditService;
