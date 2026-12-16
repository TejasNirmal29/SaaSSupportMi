import { z } from "zod";
import { orgSlugSchema } from "@/lib/orgSlug.mts";

export const PublicSignupDto = z.object({
  organizationName: z.string().min(2).max(120).trim(),
  organizationSlug: orgSlugSchema,
  adminName: z.string().min(2).max(100).trim(),
  adminEmail: z.email().toLowerCase().trim(),
  adminPhone: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
  password: z.string().min(8).max(72),
  planCode: z.string().min(2).max(40).regex(/^[A-Za-z][A-Za-z0-9_]*$/).trim().optional(),
  billingInterval: z.enum(["monthly", "yearly"]),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]),
  billingCountry: z.string().trim().transform((value) => value.toUpperCase()).refine((value) => value === "IN" || /^[A-Z]{2}$/.test(value), "Enter a two-letter billing country code (for example, IN or US)"),
  billingState: z.string().trim().max(100).optional(),
  gstin: z.string().trim().max(20).optional(),
});

export const EnterpriseQuoteDto = z.object({
  organizationName: z.string().min(2).max(120).trim(),
  contactName: z.string().min(2).max(120).trim(),
  contactEmail: z.email().toLowerCase().trim(),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  requestedUsers: z.coerce.number().int().min(1).max(100000),
  requestedAdmins: z.coerce.number().int().min(1).max(10000),
  expectedTicketsPerMonth: z.coerce.number().int().min(1).max(10000000),
  requestedStorageGb: z.coerce.number().int().min(1).max(1000000),
  billingInterval: z.enum(["monthly", "yearly"]),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]),
  requirements: z.string().max(2000).optional(),
});

export const VerifyPublicSignupDto = z.object({
  signupId: z.string().cuid(),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  razorpaySubscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});

export const TrackTicketQueryDto = z.object({
  publicId: z.string().trim().toUpperCase().regex(/^SM-[0-9A-F]{32}$/).optional(),
  orgSlug: orgSlugSchema.optional(),
  ticketNo: z.string().trim().min(3).max(40).toUpperCase().optional(),
}).refine(v => (v.publicId ? !v.orgSlug && !v.ticketNo : !!v.orgSlug && !!v.ticketNo),
  "Provide a public ID or an organization and ticket number");

export type TrackTicketQueryDtoType = z.infer<typeof TrackTicketQueryDto>;
