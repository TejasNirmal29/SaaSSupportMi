import { z } from "zod";

/** Shared org slug rules for login, forgot-password, and public track. */
export const orgSlugSchema = z
  .string()
  .min(2, "Organization code is required")
  .max(64)
  .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only")
  .toLowerCase()
  .trim();
