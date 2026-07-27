// src/modules/catalog/dto.mts
// ─────────────────────────────────────────────────────────────────────────────
// Zod DTOs for: ProductCategory, IssueType, JobType, CustomerCategory
// ─────────────────────────────────────────────────────────────────────────────
import { z } from "zod";

// ─── Shared helpers ───────────────────────────────────────────────────────────

const cuidField = (label: string) => z.cuid(`Invalid ${label} format`);

const nameField = (min = 2, max = 100) =>
  z
    .string({ error: "Name is required" })
    .min(min, `Name must be at least ${min} characters`)
    .max(max, `Name must not exceed ${max} characters`)
    .trim();

const sortOrderField = () =>
  z
    .number({ error: "sortOrder must be a number" })
    .int()
    .min(0)
    .default(0)
    .optional();

const paginationFields = {
  page: z.string().optional(),
  limit: z.string().optional(),
};

function parsePagination(raw: { page?: string; limit?: string }) {
  return {
    page: raw.page ? Math.max(1, parseInt(raw.page, 10)) : 1,
    limit: raw.limit ? Math.min(100, Math.max(1, parseInt(raw.limit, 10))) : 10,
  };
}

// ─── Shared param ─────────────────────────────────────────────────────────────
export const IdParamDto = z.object({ id: cuidField("id") });
export type IdParamDtoType = z.infer<typeof IdParamDto>;

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCT CATEGORY
// ══════════════════════════════════════════════════════════════════════════════

export const CreateProductCategoryDto = z.object({
  name: nameField(),
  sortOrder: sortOrderField(),
});
export type CreateProductCategoryDtoType = z.infer<
  typeof CreateProductCategoryDto
>;

export const UpdateProductCategoryDto = z
  .object({
    name: nameField().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.name === undefined && d.sortOrder === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });

export type UpdateProductCategoryDtoType = z.infer<
  typeof UpdateProductCategoryDto
>;

export const ProductCategoryListQueryDto = z
  .object({ ...paginationFields, search: z.string().trim().optional() })
  .transform((raw) => ({ ...parsePagination(raw), search: raw.search }));
export type ProductCategoryListQueryDtoType = z.infer<
  typeof ProductCategoryListQueryDto
>;

// ══════════════════════════════════════════════════════════════════════════════
// ISSUE TYPE
// ══════════════════════════════════════════════════════════════════════════════

export const CreateIssueTypeDto = z.object({
  name: nameField(),
  sortOrder: sortOrderField(),
  productCategoryId: cuidField("productCategoryId"),
});

export type CreateIssueTypeDtoType = z.infer<typeof CreateIssueTypeDto>;

export const UpdateIssueTypeDto = z
  .object({
    name: nameField().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.name === undefined && d.sortOrder === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });

export type UpdateIssueTypeDtoType = z.infer<typeof UpdateIssueTypeDto>;

export const IssueTypeListQueryDto = z
  .object({
    ...paginationFields,
    search: z.string().trim().optional(),
    productCategoryId: z.string().optional(),
  })
  .transform((raw) => ({
    ...parsePagination(raw),
    search: raw.search,
    productCategoryId: raw.productCategoryId,
  }));
export type IssueTypeListQueryDtoType = z.infer<typeof IssueTypeListQueryDto>;

// Option query — filter by productCategoryId (required for options endpoint)
export const IssueTypeOptionQueryDto = z.object({
  productCategoryId: cuidField("productCategoryId"),
});
export type IssueTypeOptionQueryDtoType = z.infer<
  typeof IssueTypeOptionQueryDto
>;

// ══════════════════════════════════════════════════════════════════════════════
// JOB TYPE
// ══════════════════════════════════════════════════════════════════════════════

export const CreateJobTypeDto = z.object({
  name: nameField(),
  sortOrder: sortOrderField(),
});
export type CreateJobTypeDtoType = z.infer<typeof CreateJobTypeDto>;

export const UpdateJobTypeDto = z
  .object({
    name: nameField().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.name === undefined && d.sortOrder === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateJobTypeDtoType = z.infer<typeof UpdateJobTypeDto>;

export const JobTypeListQueryDto = z
  .object({ ...paginationFields, search: z.string().trim().optional() })
  .transform((raw) => ({ ...parsePagination(raw), search: raw.search }));
export type JobTypeListQueryDtoType = z.infer<typeof JobTypeListQueryDto>;

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER CATEGORY
// ══════════════════════════════════════════════════════════════════════════════
export const CreateCustomerCategoryDto = z.object({
  name: nameField(),
  isDefault: z.boolean().default(false).optional(),
});
export type CreateCustomerCategoryDtoType = z.infer<
  typeof CreateCustomerCategoryDto
>;

export const UpdateCustomerCategoryDto = z
  .object({
    name: nameField().optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.name === undefined && d.isDefault === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateCustomerCategoryDtoType = z.infer<
  typeof UpdateCustomerCategoryDto
>;

export const CustomerCategoryListQueryDto = z
  .object({ ...paginationFields, search: z.string().trim().optional() })
  .transform((raw) => ({ ...parsePagination(raw), search: raw.search }));
export type CustomerCategoryListQueryDtoType = z.infer<
  typeof CustomerCategoryListQueryDto
>;

export const CreateCustomerTypeDto = z.object({
  name: nameField(),
  allowsProductCategory: z.boolean().default(false).optional(),
  isDefault: z.boolean().default(false).optional(),
});
export type CreateCustomerTypeDtoType = z.infer<typeof CreateCustomerTypeDto>;

export const UpdateCustomerTypeDto = z
  .object({
    name: nameField().optional(),
    allowsProductCategory: z.boolean().optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((d, ctx) => {
    if (
      d.name === undefined &&
      d.allowsProductCategory === undefined &&
      d.isDefault === undefined &&
      d.isActive === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateCustomerTypeDtoType = z.infer<typeof UpdateCustomerTypeDto>;

export const CustomerTypeListQueryDto = z
  .object({
    ...paginationFields,
    search: z.string().trim().optional(),
    isActive: z.enum(["true", "false"]).optional(),
  })
  .transform((raw) => ({
    ...parsePagination(raw),
    search: raw.search,
    isActive: raw.isActive === undefined ? undefined : raw.isActive === "true",
  }));
export type CustomerTypeListQueryDtoType = z.infer<
  typeof CustomerTypeListQueryDto
>;

// ══════════════════════════════════════════════════════════════════════════════
// TICKET CATEGORY  (CRMMI-style — used directly on Ticket.categoryId)
// ══════════════════════════════════════════════════════════════════════════════

export const CreateTicketCategoryDto = z.object({
  name: nameField(),
  sortOrder: sortOrderField(),
  isDefault: z.boolean().default(false).optional(),
});
export type CreateTicketCategoryDtoType = z.infer<
  typeof CreateTicketCategoryDto
>;

export const UpdateTicketCategoryDto = z
  .object({
    name: nameField().optional(),
    sortOrder: z.number().int().min(0).optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((d, ctx) => {
    if (
      d.name === undefined &&
      d.sortOrder === undefined &&
      d.isDefault === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one field must be provided",
      });
    }
  });
export type UpdateTicketCategoryDtoType = z.infer<
  typeof UpdateTicketCategoryDto
>;

export const TicketCategoryListQueryDto = z
  .object({ ...paginationFields, search: z.string().trim().optional() })
  .transform((raw) => ({ ...parsePagination(raw), search: raw.search }));
export type TicketCategoryListQueryDtoType = z.infer<
  typeof TicketCategoryListQueryDto
>;
