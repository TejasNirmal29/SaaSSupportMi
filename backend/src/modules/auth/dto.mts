import { z } from "zod";
import { orgSlugSchema } from "@/lib/orgSlug.mts";

/** Platform console — email + password only */
export const PlatformLoginDto = z.object({
  email: z.email("Invalid email").toLowerCase().trim(),
  password: z.string().min(6, "Password too short"),
});
export type PlatformLoginDtoType = z.infer<typeof PlatformLoginDto>;

/** Organization portal — org code required */
export const OrgLoginDto = z.object({
  email: z.email("Invalid email").toLowerCase().trim(),
  password: z.string().min(6, "Password too short"),
  orgSlug: orgSlugSchema,
});
export const EmailOrgLoginDto = z.object({
  email: z.email("Invalid email").toLowerCase().trim(),
  password: z.string().min(6).max(72),
  orgSlug: orgSlugSchema.optional(),
});
export const SelectOrganizationDto = z.object({
  challenge: z.string().min(1).max(16000),
  userId: z.string().min(1).max(100),
});
export type OrgLoginDtoType = z.infer<typeof OrgLoginDto>;

/** Agent clock-in — orgSlug optional for backward compat */
export const LoginDto = z.object({
  email: z.email("Invalid email").toLowerCase().trim(),
  password: z.string().min(6, "Password too short"),
  orgSlug: orgSlugSchema.optional(),
});
export type LoginDtoType = z.infer<typeof LoginDto>;

export const OrgSlugParamDto = z.object({
  slug: orgSlugSchema,
});
export type OrgSlugParamDtoType = z.infer<typeof OrgSlugParamDto>;

export const ForgotPasswordDto = z.object({
  email: z.string().email("Invalid email").toLowerCase().trim(),
  orgSlug: orgSlugSchema.optional(),
  useRecoveryEmail: z.boolean().optional(),
});
export type ForgotPasswordDtoType = z.infer<typeof ForgotPasswordDto>;

export const ResetPasswordDto = z.object({
  token: z.string().min(1, "Token required"),
  password: z
    .string()
    .min(8)
    .max(72)
    .regex(/[A-Z]/, "Must contain uppercase")
    .regex(/[a-z]/, "Must contain lowercase")
    .regex(/[0-9]/, "Must contain digit")
    .regex(/[^A-Za-z0-9]/, "Must contain special character"),
});
export type ResetPasswordDtoType = z.infer<typeof ResetPasswordDto>;

export const ChangePasswordDto = z.object({
  currentPassword: z.string().min(6),
  mfaCode: z.string().regex(/^\d{6}$/).optional(),
  password: z
    .string()
    .min(8)
    .max(72)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9]/),
});
export type ChangePasswordDtoType = z.infer<typeof ChangePasswordDto>;
