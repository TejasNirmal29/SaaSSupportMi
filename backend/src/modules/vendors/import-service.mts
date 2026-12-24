import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import {
  VENDOR_FIELDS, VENDOR_IMPORT_MAX_ROWS, parseVendorFile, validateVendorRows,
  type VendorInput, type VendorPreviewRow,
} from "./import-utils.mts";

const scalar = z.union([z.string().max(2000), z.number(), z.boolean()]).optional();
const rowSchema = z.object({
  rowNumber: z.number().int().min(2).max(1000000),
  code: scalar, name: scalar, contactPerson: scalar, email: scalar, additionalEmails: scalar,
  phone: scalar, serviceCategories: scalar, address: scalar, remarks: scalar, isActive: scalar,
  parserIssues: z.array(z.string().max(300)).max(5).optional(),
});
export const vendorImportRowsDto = z.object({ rows: z.array(rowSchema).min(1).max(VENDOR_IMPORT_MAX_ROWS) })
  .superRefine(({ rows }, ctx) => {
    const seen = new Set<number>();
    rows.forEach((row, i) => {
      if (seen.has(row.rowNumber)) ctx.addIssue({ code: "custom", path: ["rows", i], message: "Duplicate source row number." });
      seen.add(row.rowNumber);
    });
  });
export const vendorImportCommitDto = vendorImportRowsDto.safeExtend({
  idempotencyKey: z.uuid(), confirmPartial: z.boolean().default(false),
});
export type VendorImportCommit = z.infer<typeof vendorImportCommitDto>;
const storedResultSchema = z.object({
  processed: z.number(), imported: z.number(), failed: z.number(), skipped: z.number(),
  rows: z.array(z.object({ rowNumber: z.number(), status: z.string(), message: z.string() })),
  replayed: z.boolean(),
});

function duplicateFilter(rows: VendorInput[]) {
  const codes = [...new Set(rows.map(r => String(r.code ?? "").normalize("NFKC").trim().toUpperCase()).filter(Boolean))];
  const emails = [...new Set(rows.map(r => String(r.email ?? "").normalize("NFKC").trim().toLowerCase()).filter(Boolean))];
  return [...codes.map(code => ({ code: { equals: code, mode: "insensitive" as const } })),
    ...emails.map(email => ({ email: { equals: email, mode: "insensitive" as const } }))];
}
async function preview(rows: VendorInput[], organizationId: string) {
  const existing = await prisma.vendor.findMany({
    where: { organizationId, OR: duplicateFilter(rows) }, select: { code: true, email: true },
  });
  return validateVendorRows(rows, new Set(existing.map(v => v.code.toUpperCase())), new Set(existing.map(v => v.email.toLowerCase())));
}

export async function validateVendorImport(rows: VendorInput[], actor: JWTPayload) {
  return { rows: await preview(rows, requireOrganizationId(actor.organizationId)) };
}

export async function previewVendorImport(file: { buffer: Buffer; originalname: string }, actor: JWTPayload) {
  const parsed = await parseVendorFile(file);
  const rows: VendorInput[] = parsed.rawRows.map(row => {
    const input: Record<string, unknown> = { rowNumber: row.rowNumber, parserIssues: row.issues };
    parsed.suggestedMapping.forEach((field, i) => { if (field !== "ignore") input[field] = row.values[i] ?? ""; });
    return input as VendorInput;
  });
  return { ...parsed, rows: parsed.mappingNeeded || !rows.length ? [] : await preview(rows, requireOrganizationId(actor.organizationId)) };
}

export async function importVendors(input: VendorImportCommit, actor: JWTPayload) {
  const organizationId = requireOrganizationId(actor.organizationId);
  const requestHash = createHash("sha256").update(JSON.stringify({
    rows: input.rows, confirmPartial: input.confirmPartial,
  })).digest("hex");
  return prisma.$transaction(async tx => {
    // Serialize retries of the same request. Different requests still use the unique vendor-code constraint.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId + ":" + input.idempotencyKey}, 0))::text`;
    const key = { organizationId, idempotencyKey: input.idempotencyKey };
    const previous = await tx.vendorImportBatch.findUnique({ where: { organizationId_idempotencyKey: key } });
    if (previous) {
      if (previous.requestHash !== requestHash) throw new AppError("This import key was used for different data.", 409);
      return { ...storedResultSchema.parse(previous.result), replayed: true };
    }
    const existing = await tx.vendor.findMany({ where: { organizationId,
      OR: duplicateFilter(input.rows) }, select: { code: true, email: true } });
    const rows: VendorPreviewRow[] = validateVendorRows(input.rows,
      new Set(existing.map(v => v.code.toUpperCase())), new Set(existing.map(v => v.email.toLowerCase())));
    if (rows.some(r => r.status === "invalid") && !input.confirmPartial) {
      throw new AppError("Correct invalid rows or confirm that they should be skipped.", 422);
    }
    const valid = rows.filter(r => r.status === "valid" && r.normalized);
    const inserted = valid.length ? await tx.vendor.createManyAndReturn({
      data: valid.map(r => ({
        organizationId, ...r.normalized!, createdByUserId: actor.id,
        phone: r.normalized!.phone || null, address: r.normalized!.address || null, remarks: r.normalized!.remarks || null,
      })),
      skipDuplicates: true, select: { id: true, code: true, name: true, contactPerson: true, email: true, phone: true, additionalEmails: true },
    }) : [];
    const createdByCode = new Map(inserted.map(v => [v.code, v]));
    if (inserted.length) {
      await tx.vendorContact.createMany({ data: inserted.flatMap(v => [
        { vendorId: v.id, name: v.contactPerson, email: v.email, phone: v.phone, isPrimary: true },
        ...v.additionalEmails.map(email => ({ vendorId: v.id, name: email.split("@")[0] || email, email, isPrimary: false })),
      ]) });
      await tx.auditLog.createMany({ data: inserted.map(v => ({
        organizationId, action: "VENDOR_IMPORTED", entityType: "Vendor", entityId: v.id,
        actorName: actor.name, actorType: "USER", performedByUserId: actor.id,
        detail: { code: v.code, name: v.name, source: "vendor-import" },
      })) });
    }
    const results = rows.map(r => ({
      rowNumber: r.rowNumber,
      status: r.status === "invalid" ? "failed" : r.status === "duplicate" ? "skipped"
        : createdByCode.has(r.normalized!.code) ? "created" : "skipped",
      message: r.status === "invalid" ? r.errors.map(e => e.message).join(" | ")
        : r.status === "duplicate" || !createdByCode.has(r.normalized!.code) ? "Vendor code already exists or is duplicated." : "Vendor created.",
    }));
    const result = { processed: rows.length, imported: inserted.length,
      failed: results.filter(r => r.status === "failed").length,
      skipped: results.filter(r => r.status === "skipped").length, rows: results, replayed: false };
    await tx.vendorImportBatch.create({ data: { ...key, requestHash, result } });
    return result;
  }, { timeout: 30000, maxWait: 10000 });
}

export { VENDOR_FIELDS };
