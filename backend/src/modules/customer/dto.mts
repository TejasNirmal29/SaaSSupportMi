// src/modules/customer/dto.mts
import { z } from "zod";

// ─── Reusable field builders ──────────────────────────────────────────────────

const nameField = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .min(2)
    .max(100)
    .trim();

const phoneField = z
  .string()
  .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number");

// Works for both JSON booleans and query-string / multipart strings
const booleanField = z.preprocess((val) => {
  if (["true", true, "1", 1].includes(val as never)) return true;
  if (["false", false, "0", 0].includes(val as never)) return false;
  return val;
}, z.boolean());

// Google Maps URL — accepts short links (maps.app.goo.gl) and full maps.google.com / goo.gl
const gmapLinkField = z
  .string()
  .url("Must be a valid URL")
  .refine(
    (v) =>
      /maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl|google\.[a-z]+\/maps/i.test(
        v,
      ),
    "Must be a Google Maps link",
  );

// ─── Create ──────────────────────────────────────────────────────────────────
export const CreateCustomerDto = z.object({
  companyName: nameField("Company name"),
  pocName: nameField("POC name"),
  pocPhone: phoneField,
  pocEmail: z.email("Invalid email").toLowerCase().trim(),
  city: nameField("City"),
  address: z.string().min(2).max(300).trim().optional(),
  gmapLink: gmapLinkField.optional(),
  /** Some customers may use a future customer portal; default off */
  portalEnabled: booleanField.optional().default(false),
});

export type CreateCustomerDtoType = z.infer<typeof CreateCustomerDto>;
export type CreateCustomerInputType = CreateCustomerDtoType;

// ─── Quick create (minimal fields for ticket flow) ───────────────────────────
export const QuickCreateCustomerDto = z.object({
  companyName: nameField("Company name"),
  pocName: nameField("POC name"),
  pocPhone: phoneField,
  pocEmail: z.email("Invalid email").toLowerCase().trim(),
  city: z.string().min(2).max(100).trim().optional(),
});

export type QuickCreateCustomerDtoType = z.infer<typeof QuickCreateCustomerDto>;

// ─── Update ──────────────────────────────────────────────────────────────────
export const UpdateCustomerDto = z
  .object({
    companyName: nameField("Company name").optional(),
    pocName: nameField("POC name").optional(),
    pocPhone: phoneField.optional(),
    pocEmail: z.email("Invalid email").toLowerCase().trim().optional(),
    city: nameField("City").optional(),
    address: z.string().min(2).max(300).trim().optional(),
    gmapLink: gmapLinkField.optional(),
    isActive: booleanField.optional(),
    portalEnabled: booleanField.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateCustomerDtoType = z.infer<typeof UpdateCustomerDto>;

// ─── Soft delete ─────────────────────────────────────────────────────────────
export const SoftDeleteCustomerDto = z.object({
  reason: z.string().max(500).trim().optional(),
});
export type SoftDeleteCustomerDtoType = z.infer<typeof SoftDeleteCustomerDto>;

// ─── List query ──────────────────────────────────────────────────────────────
export const CustomerListQueryDto = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  pocPhone: z.string().trim().optional(),
  pocEmail: z.string().trim().toLowerCase().optional(),
});

export type CustomerListQueryDtoType = z.infer<typeof CustomerListQueryDto>;

// ─── Param ───────────────────────────────────────────────────────────────────
export const IdParamDto = z.object({ id: z.string().cuid("Invalid ID") });
export type IdParamDtoType = z.infer<typeof IdParamDto>;

// ─── Search ──────────────────────────────────────────────────────────────────
export const CustomerSearchQueryDto = z.object({
  q: z
    .string()
    .min(1)
    .max(100)
    .transform((v) => v.trim()),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
export type CustomerSearchQueryDtoType = z.infer<typeof CustomerSearchQueryDto>;
