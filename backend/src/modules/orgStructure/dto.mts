import { z } from "zod";
import { parsePagination } from "@/lib/pagination.mts";

export const IdParamDto = z.object({ id: z.string().min(1) });

/** Shared list query for departments / branches. */
export const OrgStructureListQueryDto = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().trim().max(200).optional(),
    /** When true, only return active records (for pickers). */
    activeOnly: z
      .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
      .optional()
      .transform((v) => {
        if (v === undefined) return undefined;
        if (typeof v === "boolean") return v;
        return v === "true" || v === "1";
      }),
  })
  .transform((raw) => {
    const { page, limit } = parsePagination(raw);
    return {
      page,
      limit,
      search: raw.search || undefined,
      activeOnly: raw.activeOnly === true ? true : undefined,
    };
  });
export type OrgStructureListQueryDtoType = z.infer<typeof OrgStructureListQueryDto>;

export const CreateDepartmentDto = z.object({
  name: z.string().min(1).max(128).trim(),
  code: z.string().max(32).trim().optional(),
  email: z.string().email().optional().or(z.literal("")),
  managerId: z.string().min(1).optional().nullable(),
});
export type CreateDepartmentDtoType = z.infer<typeof CreateDepartmentDto>;

export const UpdateDepartmentDto = CreateDepartmentDto.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateDepartmentDtoType = z.infer<typeof UpdateDepartmentDto>;

export const CreateBranchDto = z.object({
  name: z.string().min(1).max(128).trim(),
  code: z.string().max(32).trim().optional(),
  address: z.string().max(500).trim().optional().or(z.literal("")),
  managerId: z.string().min(1).optional().nullable(),
});
export type CreateBranchDtoType = z.infer<typeof CreateBranchDto>;

export const UpdateBranchDto = CreateBranchDto.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateBranchDtoType = z.infer<typeof UpdateBranchDto>;
