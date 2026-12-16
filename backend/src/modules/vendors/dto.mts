import { z } from "zod";

export const createVendorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  contactPerson: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  additionalEmails: z.array(z.string().trim().email().toLowerCase()).optional().default([]),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  serviceCategories: z.array(z.string().trim().min(1).max(80)).optional().default([]),
  remarks: z.string().trim().max(1000).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});
export const updateVendorSchema = createVendorSchema.partial();
