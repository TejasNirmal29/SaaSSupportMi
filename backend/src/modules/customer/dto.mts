// src/modules/customer/dto.mts
import { z } from "zod";

// ─── Reusable field builders ──────────────────────────────────────────────────

const nameField = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(100, `${label} must be 100 characters or fewer`);

export function normalizeCustomerIndianMobile(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (typeof value === "number" && (!Number.isSafeInteger(value) || value < 0)) return undefined;
  let phone = String(value).trim().replace(/[\s().-]/g, "");
  if (phone.startsWith("+91")) phone = phone.slice(3);
  else if (phone.startsWith("91") && phone.length === 12) phone = phone.slice(2);
  return /^[6-9]\d{9}$/.test(phone) ? phone : undefined;
}

const phoneField = z
  .union([z.string(), z.number()])
  .transform((value) => normalizeCustomerIndianMobile(value) ?? "")
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Must be a valid Indian mobile number"));
const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email("Invalid email address"));

// Works for both JSON booleans and query-string / multipart strings
const booleanField = z.preprocess((val) => {
  if (["true", true, "1", 1].includes(val as never)) return true;
  if (["false", false, "0", 0].includes(val as never)) return false;
  return val;
}, z.boolean());

// Google Maps URL — accepts short links (maps.app.goo.gl) and full maps.google.com / goo.gl
export function isGoogleMapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "maps.app.goo.gl") return true;
    if (host === "goo.gl") return /^\/maps(?:\/|$)/i.test(url.pathname);
    const googleDomain = /^(?:com|[a-z]{2,3}|co\.[a-z]{2})$/;
    const suffix = host.match(/^(?:maps\.)?google\.(.+)$/)?.[1];
    if (suffix && googleDomain.test(suffix)) return host.startsWith("maps.");
    const webHost = host.match(/^(?:www\.)?google\.(.+)$/)?.[1];
    return Boolean(webHost && googleDomain.test(webHost) && /^\/maps(?:\/|$)/i.test(url.pathname));
  } catch {
    return false;
  }
}

const optionalAddressField = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value,
  z.string().trim().min(2).max(300).optional(),
);
const optionalUpdateAddressField = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? null : value,
  z.string().trim().min(2).max(300).nullable().optional(),
);
const gmapLinkField = z
  .string()
  .trim()
  .max(2048, "Google Maps link must be 2,048 characters or fewer")
  .url("Enter a valid Google Maps URL")
  .refine(isGoogleMapsUrl, "Use a secure Google Maps link");
const optionalGmapField = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value,
  gmapLinkField.optional(),
);
const optionalUpdateGmapField = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? null : value,
  gmapLinkField.nullable().optional(),
);

// ─── Create ──────────────────────────────────────────────────────────────────
export const CreateCustomerDto = z.object({
  companyName: nameField("Company name"),
  pocName: nameField("POC name"),
  pocPhone: phoneField,
  pocEmail: emailField,
  city: nameField("City"),
  address: optionalAddressField,
  gmapLink: optionalGmapField,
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
  pocEmail: emailField,
  city: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? undefined : value,
    z.string().trim().min(2).max(100).optional(),
  ),
});

export type QuickCreateCustomerDtoType = z.infer<typeof QuickCreateCustomerDto>;

// ─── Update ──────────────────────────────────────────────────────────────────
export const UpdateCustomerDto = z
  .object({
    companyName: nameField("Company name").optional(),
    pocName: nameField("POC name").optional(),
    pocPhone: phoneField.optional(),
    pocEmail: emailField.optional(),
    city: nameField("City").optional(),
  address: optionalUpdateAddressField,
  gmapLink: optionalUpdateGmapField,
    isActive: booleanField.optional(),
    portalEnabled: booleanField.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateCustomerDtoType = z.infer<typeof UpdateCustomerDto>;

// ─── Soft delete ─────────────────────────────────────────────────────────────
// DELETE requests without a reason legitimately have no JSON body. Express
// leaves req.body undefined in that case, so normalize it before validation.
export const SoftDeleteCustomerDto = z.preprocess(
  (value) => value ?? {},
  z.object({
    reason: z.string().max(500).trim().optional(),
  }),
);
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

const CustomerImportRowDto = z.object({
  rowNumber: z.coerce.number().int().min(2).max(1_000_000),
  companyName: z.unknown().optional(),
  city: z.unknown().optional(),
  address: z.unknown().optional(),
  gmapLink: z.unknown().optional(),
  pocName: z.unknown().optional(),
  pocPhone: z.unknown().optional(),
  pocEmail: z.unknown().optional(),
  parserIssues: z.array(z.string().max(300)).max(5).optional(),
});

const customerImportRowsSchema = z.object({
  rows: z.array(CustomerImportRowDto).min(1).max(100),
});
const uniqueCustomerImportRowsSchema = customerImportRowsSchema.superRefine(({ rows }, context) => {
  const seen = new Set<number>();
  rows.forEach((row, index) => {
    if (seen.has(row.rowNumber)) {
      context.addIssue({ code: "custom", path: ["rows", index, "rowNumber"], message: "Each customer row must have a unique source row number." });
    }
    seen.add(row.rowNumber);
  });
});
export const CustomerImportRowsDto = uniqueCustomerImportRowsSchema;
export type CustomerImportRowsDtoType = z.infer<typeof CustomerImportRowsDto>;

export const CustomerImportRepeatConfirmationDto = customerImportRowsSchema;

export const CustomerImportCommitDto = uniqueCustomerImportRowsSchema.extend({
  idempotencyKey: z.uuid(),
  confirmPartial: z.boolean().default(false),
  confirmPossibleDuplicates: z.boolean().default(false),
  confirmRepeatAsNew: z.boolean().default(false),
});
export type CustomerImportCommitDtoType = z.infer<typeof CustomerImportCommitDto>;
