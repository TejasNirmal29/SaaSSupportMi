// src/modules/reports/reports.dto.mts
import { z } from "zod";
import {
  startOfDay,
  endOfDay,
  subDays,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfQuarter,
  endOfQuarter,
  startOfYear,
  endOfYear,
} from "date-fns";

// ─── Preset resolver ──────────────────────────────────────────────────────────

export function resolvePreset(preset: string): { from: Date; to: Date } {
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now), to: endOfDay(now) };
    case "yesterday": {
      const d = subDays(now, 1);
      return { from: startOfDay(d), to: endOfDay(d) };
    }
    case "this_week":
      return {
        from: startOfWeek(now, { weekStartsOn: 1 }),
        to: endOfWeek(now, { weekStartsOn: 1 }),
      };
    case "last_week": {
      const d = subDays(now, 7);
      return {
        from: startOfWeek(d, { weekStartsOn: 1 }),
        to: endOfWeek(d, { weekStartsOn: 1 }),
      };
    }
    case "this_month":
      return { from: startOfMonth(now), to: endOfMonth(now) };
    case "last_month": {
      const d = subDays(startOfMonth(now), 1);
      return { from: startOfMonth(d), to: endOfMonth(d) };
    }
    case "this_quarter":
      return { from: startOfQuarter(now), to: endOfQuarter(now) };
    case "this_year":
      return { from: startOfYear(now), to: endOfYear(now) };
    case "all_time":
      return { from: new Date(0), to: endOfDay(now) };
    default:
      // FIX: throw instead of silently falling back to "today" — an unknown
      // preset reaching here means validation failed to catch it, which is a
      // programming error that should surface loudly rather than hiding.
      throw new Error(`Unknown preset: "${preset}"`);
  }
}

// ─── Shared Zod helpers ───────────────────────────────────────────────────────

const isoDate = z
  .string()
  .datetime({ offset: true })
  .transform((v) => new Date(v))
  .optional();

// FIX: guard against NaN — parseInt("abc") === NaN which passes z.string()
// transform but then fails z.number() with an unhelpful "Expected number" error.
// Validate that the raw string looks like a positive integer first.
const positiveInt = (def: number, max = 100) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined) return def;
      const n = parseInt(v, 10);
      // Return NaN through so the subsequent .pipe validation can produce a
      // clear, field-level error message instead of a type crash.
      return Number.isNaN(n) ? NaN : n;
    })
    .pipe(
      z
        .number()
        .int("Must be an integer")
        .positive("Must be positive")
        .max(max, `Cannot exceed ${max}`),
    );

export const PresetEnum = z
  .enum([
    "today",
    "yesterday",
    "this_week",
    "last_week",
    "this_month",
    "last_month",
    "this_quarter",
    "this_year",
    "all_time",
  ])
  .optional();

// ─── Tech Report Query ────────────────────────────────────────────────────────

export const TechReportQueryDto = z
  .object({
    preset: PresetEnum,
    from: isoDate,
    to: isoDate,
    technicianId: z.string().cuid().optional(),
    city: z.string().min(1).max(100).optional(),
    search: z.string().min(1).max(100).optional(),
    branchId: z.string().optional(),
    page: positiveInt(1),
    limit: positiveInt(20),
  })
  .refine((d) => !(d.from && d.to && d.from > d.to), {
    message: "'from' must be before 'to'",
    path: ["from"],
  })
  .refine((d) => Boolean(d.from) === Boolean(d.to), {
    message: "'from' and 'to' must be provided together",
    path: ["from"],
  })
  .refine((d) => !(d.preset && (d.from || d.to)), {
    message: "Use either a preset or a custom date range, not both",
    path: ["preset"],
  });

export type TechReportQueryDtoType = z.infer<typeof TechReportQueryDto>;

// ─── Overview Query ───────────────────────────────────────────────────────────

export const OverviewQueryDto = z.object({
    preset: PresetEnum,
    from:   z.coerce.date().optional(),
    to:     z.coerce.date().optional(),
    date:   z.iso.date().optional(),
    branchId: z.string().optional(),
  })
  .refine((d) => !(d.from && d.to && d.from > d.to), {
    message: "'from' must be before 'to'",
    path: ["from"],
  })
  .refine((d) => Boolean(d.from) === Boolean(d.to), {
    message: "'from' and 'to' must be provided together",
    path: ["from"],
  })
  .refine((d) => !(d.preset && (d.from || d.to)), {
    message: "Use either a preset or a custom date range, not both",
    path: ["preset"],
  })
  .refine((d) => !(d.date && (d.preset || d.from || d.to)), {
    message: "Use either a single date, a preset, or a custom date range",
    path: ["date"],
  });

export type OverviewQueryDtoType = z.infer<typeof OverviewQueryDto>;

// ─── Customer Report Query ────────────────────────────────────────────────────

export const CustomerReportQueryDto = z
  .object({
    preset: PresetEnum,
    from: isoDate,
    to: isoDate,
    customerId: z.string().cuid().optional(),
    city: z.string().min(1).max(100).optional(),
    search: z.string().min(1).max(100).optional(),
    branchId: z.string().optional(),
    page: positiveInt(1),
    limit: positiveInt(20),
  })
  .refine((d) => !(d.from && d.to && d.from > d.to), {
    message: "'from' must be before 'to'",
    path: ["from"],
  })
  .refine((d) => Boolean(d.from) === Boolean(d.to), {
    message: "'from' and 'to' must be provided together",
    path: ["from"],
  })
  .refine((d) => !(d.preset && (d.from || d.to)), {
    message: "Use either a preset or a custom date range, not both",
    path: ["preset"],
  });

export type CustomerReportQueryDtoType = z.infer<typeof CustomerReportQueryDto>;

const vendorPageNumber = (fallback: number, max: number) =>
  z.string().regex(/^[1-9]\d*$/).optional()
    .transform(v => v === undefined ? fallback : Number(v))
    .pipe(z.number().int().positive().max(max));

export const VendorReportQueryDto = z.object({
  preset: PresetEnum,
  from: isoDate,
  to: isoDate,
  branchId: z.string().min(1).max(100).optional(),
  vendorId: z.string().cuid().optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: vendorPageNumber(1, 1000000),
  limit: vendorPageNumber(20, 100),
}).refine((d) => Boolean(d.from) === Boolean(d.to), {
  message: "Provide both from and to", path: ["from"],
}).refine((d) => !(d.from && d.to && d.from > d.to), {
  message: "'from' must be before 'to'", path: ["from"],
}).refine((d) => !(d.preset && (d.from || d.to)), {
  message: "Use either a preset or a custom date range", path: ["preset"],
});
export type VendorReportQuery = z.infer<typeof VendorReportQueryDto>;
