import { z } from "zod";

const nameField = z.string().trim().min(2).max(100);

const phoneField = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Invalid Indian mobile number");

const emailField = z.string().trim().toLowerCase().email("Invalid email");

const panField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, "Invalid PAN number");

const optionalString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : undefined));

export const CreateUserDto = z.object({
  fullName: nameField,
  phone: phoneField,
  email: emailField,
  city: nameField,
  password: z
    .string()
    .max(72)
    .optional()
    .transform((v) => {
      const t = typeof v === "string" ? v.trim() : v;
      return t ? t : undefined;
    })
    .refine((v) => v === undefined || v.length >= 8, {
      message: "Password must be at least 8 characters",
    }),
  orgRoleId: z.string().min(1, "Role & permissions assignment is required"),
  departmentId: z.string().cuid().optional().nullable(),
  /** @deprecated Prefer primaryBranchId + branchIds */
  branchId: z.string().cuid().optional().nullable(),
  primaryBranchId: z.string().cuid().optional().nullable(),
  branchIds: z.array(z.string().cuid()).optional(),

  panNumber: panField
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  address: optionalString,

  joinDate: z.coerce.date().default(() => new Date()),
  dob: z.coerce
    .date()
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
});

export type CreateUserDtoType = z.infer<typeof CreateUserDto>;

export const UpdateUserDto = z
  .object({
    fullName: nameField.optional(),
    phone: phoneField.optional(),
    email: emailField.optional(),
    city: nameField.optional(),
    password: z.string().min(8).max(72).optional(),
    orgRoleId: z.string().min(1).optional(),
    departmentId: z.string().cuid().optional().nullable(),
    /** @deprecated Prefer primaryBranchId + branchIds */
    branchId: z.string().cuid().optional().nullable(),
    primaryBranchId: z.string().cuid().optional().nullable(),
    branchIds: z.array(z.string().cuid()).optional(),

    panNumber: panField.optional().nullable(),
    address: optionalString,
    joinDate: z.coerce.date().optional(),
    dob: z.coerce.date().optional().nullable(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export type UpdateUserDtoType = z.infer<typeof UpdateUserDto>;

export const UserListQueryDto = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  isActive: z.coerce.boolean().optional(),
});
export type UserListQueryDtoType = z.infer<typeof UserListQueryDto>;

export const UserOptionsQueryDto = z.object({
  // Branch IDs can be CUIDs or legacy UUIDs.
  branchId: z.string().min(1).max(64).optional(),
});
export type UserOptionsQueryDtoType = z.infer<typeof UserOptionsQueryDto>;

export const IdParamDto = z.object({ id: z.string().cuid("Invalid ID") });
export type IdParamDtoType = z.infer<typeof IdParamDto>;

/** Request body still uses `technicians` for FE/API compat */
export const BulkCreateUserDto = z.object({
  technicians: z
    .array(CreateUserDto)
    .min(1, "At least one user required")
    .max(100, "Cannot bulk upload more than 100 users at once"),
});

export type BulkCreateUserDtoType = z.infer<typeof BulkCreateUserDto>;

/** Entry field `technicianId` kept as request alias for FE compat */
export const BulkSendCredentialsDto = z.object({
  entries: z
    .array(
      z.object({
        technicianId: z.string().cuid("Invalid user ID"),
        password: z.string().optional(), // ignored for compatibility; invitation links are used instead
      }),
    )
    .min(1, "At least one entry required")
    .max(100, "Cannot send more than 100 emails at once"),
});

export type BulkSendCredentialsDtoType = z.infer<typeof BulkSendCredentialsDto>;

export const EmployeeImportRequestDto = z.object({
  records: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  defaultOrgRoleId: z.string().min(1),
  defaultBranchId: z.string().min(1).optional().nullable(),
  confirmSkipped: z.boolean().default(false),
});
export type EmployeeImportRequestDtoType = z.infer<typeof EmployeeImportRequestDto>;

export const ResendEmployeeInvitationsDto = z.object({
  userIds: z.array(z.string().cuid()).min(1).max(100),
});
export type ResendEmployeeInvitationsDtoType = z.infer<typeof ResendEmployeeInvitationsDto>;

// ─── Self-profile update (EMPLOYEE / ORG_ADMIN) ──────────────────────────────
export const UpdateUserProfileDto = z
  .object({
    fullName: nameField.optional(),
    phone: phoneField.optional(),
    email: emailField.optional(),
    city: nameField.optional(),

    panNumber: panField.optional().nullable(),
    address: optionalString,
    joinDate: z.coerce.date().optional(),
    dob: z.coerce.date().optional().nullable(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export type UpdateUserProfileDtoType = z.infer<typeof UpdateUserProfileDto>;
