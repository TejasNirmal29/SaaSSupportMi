// src/modules/ticket/dto.mts
import { z } from "zod";
import { $Enums } from "@prisma/client.ts";

const { TicketStatus, TicketPriority, TicketChannel, TicketSource } = $Enums;
const cuidField = (label: string) => z.string().cuid(`Invalid ${label} format`);
// Imported legacy branches can use UUID identifiers; newly created branches
// use CUIDs. Both are opaque IDs and are checked against the tenant in service.
const branchIdField = z.string().min(1).max(64);

// ─── Create ───────────────────────────────────────────────────────────────────
export const CreateTicketDto = z
  .object({
    channel: z.enum(TicketChannel).default(TicketChannel.INTERNAL),
    subject: z
      .string({ error: "Subject is required" })
      .min(3)
      .max(200)
      .trim(),
    description: z
      .string({ error: "Description is required" })
      .min(10)
      .max(5000)
      .trim(),
    categoryId: cuidField("categoryId").optional(),
    departmentId: cuidField("departmentId").optional(),
    branchId: branchIdField.optional(),
    customerId: cuidField("customerId").optional(),
    requestedByUserId: cuidField("requestedByUserId").optional(),
    secondaryPhone: z
      .string()
      .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number")
      .optional(),
    priority: z.enum(TicketPriority).default(TicketPriority.MEDIUM),
    source: z.enum(TicketSource).optional(),
    dueAt: z.coerce.date().optional(),
    serviceLocation: z.string().max(200).trim().optional(),
    // Assignee (User) aliases — technicianId/technicianIds retained for API/frontend compat
    assigneeId: cuidField("assigneeId").optional(),
    assigneeIds: z.array(cuidField("assigneeId")).optional(),
    technicianId: cuidField("technicianId").optional(),
    technicianIds: z.array(cuidField("technicianId")).optional(),
    vendorAssignment: z.object({
      vendorId: cuidField("vendorId"),
      recipientEmails: z.array(z.string().trim().email().toLowerCase()).min(1),
      instructions: z.string().trim().max(2000).optional(),
    }).optional(),
    createRequestKey: z.string().uuid().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.channel === TicketChannel.EXTERNAL && !d.customerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "customerId is required for external tickets",
        path: ["customerId"],
      });
    }
    if (d.vendorAssignment && d.channel !== TicketChannel.INTERNAL) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Vendor tickets must use the internal ticket channel", path: ["channel"] });
    }
  });

export type CreateTicketDtoType = z.infer<typeof CreateTicketDto>;

// ─── Update (ORG_ADMIN) ───────────────────────────────────────────────────────
export const UpdateTicketDto = z
  .object({
    priority: z.enum(TicketPriority).optional(),
    subject: z.string().min(3).max(200).trim().optional(),
    description: z.string().min(10).max(5000).trim().optional(),
    categoryId: cuidField("categoryId").nullable().optional(),
    departmentId: cuidField("departmentId").nullable().optional(),
    branchId: branchIdField.optional(),
    dueAt: z.coerce.date().nullable().optional(),
    serviceLocation: z.string().max(200).trim().optional(),
    secondaryPhone: z
      .string()
      .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number")
      .nullable()
      .optional(),
  })
  .superRefine((d, ctx) => {
    const hasField = Object.values(d).some((v) => v !== undefined);
    if (!hasField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });

export type UpdateTicketDtoType = z.infer<typeof UpdateTicketDto>;

// ─── Assign assignee/user (ORG_ADMIN) ─────────────────────────────────────────
// Prefer assigneeId / assigneeIds; technicianId / technicianIds kept as aliases
export const AssignTechnicianDto = z
  .object({
    assigneeId: cuidField("assigneeId").optional(),
    assigneeIds: z.array(cuidField("assigneeId")).optional(),
    /** @deprecated Use assigneeId */
    technicianId: cuidField("technicianId").optional(),
    /** @deprecated Use assigneeIds */
    technicianIds: z.array(cuidField("technicianId")).optional(),
  })
  .refine(
    (data) => {
      const ids =
        data.assigneeIds?.length
          ? data.assigneeIds
          : data.assigneeId
            ? [data.assigneeId]
            : data.technicianIds?.length
              ? data.technicianIds
              : data.technicianId
                ? [data.technicianId]
                : [];
      return ids.length > 0;
    },
    {
      message:
        "Must provide assigneeId/assigneeIds (or legacy technicianId/technicianIds)",
    },
  );
export type AssignTechnicianDtoType = z.infer<typeof AssignTechnicianDto>;

// ─── Update status (not CLOSED — use close endpoint) ───────────────────────
export const UpdateStatusDto = z.object({
  status: z.enum(
    [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.PENDING] as const,
    {
      error:
        "Status must be OPEN, IN_PROGRESS, or PENDING. Use the close endpoint for CLOSED.",
    },
  ),
  note: z.string().max(500).trim().optional(),
  proofPhotoUrls: z.array(z.string().min(1)).optional(),
});
export type UpdateStatusDtoType = z.infer<typeof UpdateStatusDto>;

// ─── Close ticket ─────────────────────────────────────────────────────────────
export const CloseTicketDto = z.object({
  resolution: z
    .string({ error: "Resolution is required" })
    .min(5)
    .max(2000)
    .trim(),
  proofPhotoUrls: z.array(z.string().min(1)).default([]),
  note: z.string().max(500).trim().optional(),
});
export type CloseTicketDtoType = z.infer<typeof CloseTicketDto>;

// ─── List query ───────────────────────────────────────────────────────────────
const TicketListViewPreset = z.enum(["my_open", "unassigned", "overdue"]);

export const TicketListQueryDto = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    status: z.enum(TicketStatus).optional(),
    priority: z.enum(TicketPriority).optional(),
    channel: z.enum(TicketChannel).optional(),
    fulfillmentType: z.enum(["INTERNAL_TEAM", "EXTERNAL_VENDOR"]).optional(),
    vendorId: z.string().optional(),
    vendorWorkStatus: z.enum(["ASSIGNED", "ACCEPTED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "ON_HOLD", "COMPLETED_PENDING_CLOSURE"]).optional(),
    approvalStatus: z.enum(["NONE", "PENDING_APPROVAL", "APPROVED", "REJECTED"]).optional(),
    pendingClosureValidation: z
      .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === true || v === "true" || v === "1")),
    search: z.string().trim().optional(),
    categoryId: z.string().optional(),
    departmentId: z.string().optional(),
    customerId: cuidField("customerId").optional(),
    branchId: z
      .string()
      .optional()
      .transform((v) => (v && v !== "all" ? v : undefined)),
    technicianId: z.string().optional(),
    assigneeId: z.string().optional(),
    fromDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    toDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    // ↓ export-only params — pass through without validation
    from: z.string().optional(),
    to: z.string().optional(),
    /**
     * List queue presets: my_open | unassigned | overdue
     * Export date presets (this_month, …) are also accepted here and ignored on list.
     */
    preset: z.string().optional(),
    _t: z.coerce.number().optional(),
    overdue: z
      .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
      .optional()
      .transform((v) => {
        if (v === undefined) return undefined;
        if (typeof v === "boolean") return v;
        return v === "true" || v === "1";
      }),
  })
  .transform((raw) => {
    const listPresets = new Set(["my_open", "unassigned", "overdue"]);
    const listPreset =
      raw.preset && listPresets.has(raw.preset)
        ? (raw.preset as "my_open" | "unassigned" | "overdue")
        : undefined;
    return {
      ...raw,
      assigneeId: raw.assigneeId ?? raw.technicianId,
      /** Resolved list queue preset (undefined for export date presets) */
      listPreset: listPreset ?? (raw.overdue ? ("overdue" as const) : undefined),
      fromDate: raw.fromDate ? new Date(raw.fromDate) : undefined,
      toDate: raw.toDate
        ? new Date(new Date(raw.toDate).setHours(23, 59, 59, 999))
        : undefined,
    };
  });
export type TicketListQueryDtoType = z.infer<typeof TicketListQueryDto>;
export { TicketListViewPreset };

// ─── Comments ─────────────────────────────────────────────────────────────────
export const CreateCommentDto = z.object({
  body: z.string().min(1).max(5000).trim(),
  isInternal: z.boolean().optional().default(false),
});
export type CreateCommentDtoType = z.infer<typeof CreateCommentDto>;

// ─── Soft-delete reason (optional body) ───────────────────────────────────────
export const SoftDeleteTicketDto = z.object({
  reason: z.string().max(500).trim().optional(),
});
export type SoftDeleteTicketDtoType = z.infer<typeof SoftDeleteTicketDto>;

// ─── Remove technician/assignee (ORG_ADMIN) ─────────────────────────────────
export const RemoveTechnicianDto = AssignTechnicianDto;
export type RemoveTechnicianDtoType = AssignTechnicianDtoType;

// ─── Param ────────────────────────────────────────────────────────────────────
export const IdParamDto = z.object({ id: cuidField("id") });
export type IdParamDtoType = z.infer<typeof IdParamDto>;
