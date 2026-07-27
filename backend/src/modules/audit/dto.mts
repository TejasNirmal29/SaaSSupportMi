import { z } from "zod";
import { ActorType } from "@prisma/client.ts";

export const AuditLogListQueryDto = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  // Accept string input for `action` so callers can send human-friendly
  // values (e.g. "password reset" or "ticket created"). The service will
  // normalize and map these to the concrete `AuditAction` enum values.
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  actorType: z.nativeEnum(ActorType).optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});

export type AuditLogListQueryDtoType = z.infer<typeof AuditLogListQueryDto>;

export const IdParamDto = z.object({
  id: z.string().cuid("Invalid audit log ID"),
});

export type IdParamDtoType = z.infer<typeof IdParamDto>;
