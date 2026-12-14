import { z } from "zod";
import { $Enums } from "@prisma/client.ts";
import { TICKET_ATTACHMENT_TYPES } from "@/lib/ticket-settings.mts";

const { TicketPriority } = $Enums;
const cuidField = (label: string) => z.string().cuid(`Invalid ${label} format`);

// ─── Ticket org settings ─────────────────────────────────────────────────────
export const UpdateTicketSettingsDto = z.object({
  slaHours: z
    .object({
      LOW: z.number().positive().optional(),
      MEDIUM: z.number().positive().optional(),
      HIGH: z.number().positive().optional(),
      URGENT: z.number().positive().optional(),
    })
    .optional(),
  escalationTechHours: z.number().positive().optional(),
  escalationAdminHours: z.number().positive().optional(),
  externalVendor: z.object({
    enabled: z.boolean().optional(),
    requireBranchHeadApproval: z.boolean().optional(),
    accessValidityDays: z.number().int().min(1).max(90).optional(),
  }).optional(),
  ticketRules: z.object({
    customerEnabled: z.boolean().optional(),
    customerAllowedTypes: z.array(z.enum(TICKET_ATTACHMENT_TYPES)).min(1).max(TICKET_ATTACHMENT_TYPES.length).optional(),
    customerMaxFileBytes: z.number().int().min(1).max(10_000_000).optional(),
    vendorAllowedTypes: z.array(z.enum(TICKET_ATTACHMENT_TYPES)).min(1).max(TICKET_ATTACHMENT_TYPES.length).optional(),
    vendorMaxFileBytes: z.number().int().min(1).max(4_999_999).optional(),
  }).optional(),
});
export type UpdateTicketSettingsDtoType = z.infer<typeof UpdateTicketSettingsDto>;

// ─── Saved views ─────────────────────────────────────────────────────────────
export const CreateSavedViewDto = z.object({
  name: z.string().min(1).max(100).trim(),
  filters: z.record(z.string(), z.unknown()).default({}),
  isDefault: z.boolean().optional().default(false),
});
export type CreateSavedViewDtoType = z.infer<typeof CreateSavedViewDto>;

export const UpdateSavedViewDto = z
  .object({
    name: z.string().min(1).max(100).trim().optional(),
    filters: z.record(z.string(), z.unknown()).optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((d, ctx) => {
    if (Object.values(d).every((v) => v === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateSavedViewDtoType = z.infer<typeof UpdateSavedViewDto>;

// ─── Canned responses ────────────────────────────────────────────────────────
export const CreateCannedResponseDto = z.object({
  title: z.string().min(1).max(200).trim(),
  body: z.string().min(1).max(5000).trim(),
  categoryId: cuidField("categoryId").optional(),
  isActive: z.boolean().optional().default(true),
});
export type CreateCannedResponseDtoType = z.infer<typeof CreateCannedResponseDto>;

export const UpdateCannedResponseDto = z
  .object({
    title: z.string().min(1).max(200).trim().optional(),
    body: z.string().min(1).max(5000).trim().optional(),
    categoryId: cuidField("categoryId").nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((d, ctx) => {
    if (Object.values(d).every((v) => v === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateCannedResponseDtoType = z.infer<typeof UpdateCannedResponseDto>;

export const IdParamDto = z.object({ id: cuidField("id") });
export type IdParamDtoType = z.infer<typeof IdParamDto>;

/** Re-export for settings validation helpers */
export const TicketPriorityValues = TicketPriority;
