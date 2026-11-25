import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma.mts";
import type { Prisma } from "@prisma/client.ts";
import { AuditAction, ActorType } from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { assertCanAddContact, requireOrganizationId } from "@/lib/planLimits.mts";
import AuditService from "@/utils/audit.service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import customerService from "./service.mts";
import type { CustomerImportCommitDtoType, CustomerImportRowsDtoType } from "./dto.mts";
import {
  CUSTOMER_IMPORT_FIELDS,
  CUSTOMER_IMPORT_HEADERS,
  CUSTOMER_IMPORT_MAX_BYTES,
  CUSTOMER_IMPORT_MAX_ROWS,
  buildCustomerCsvTemplate,
  buildCustomerTemplate,
  mapCustomerRawRows,
  normalizeCompanyKey,
  parseCustomerImportFile,
  validateCustomerImportRows,
  type CustomerImportField,
  type CustomerImportInput,
  type CustomerImportPreviewRow,
  type ParsedCustomerFile,
} from "./import-utils.mts";

type ImportDb = typeof prisma | Prisma.TransactionClient;
type CustomerImportSummary = {
  processed: number;
  imported: number;
  contactsCreated: number;
  possibleDuplicates: number;
  invalid: number;
  failed: number;
  rows: { rowNumber: number; status: "imported" | "invalid" | "failed"; customerId?: string; errors?: { field: string; message: string }[] }[];
};

function summarize(rows: CustomerImportPreviewRow[]) {
  return {
    total: rows.length,
    valid: rows.filter((row) => row.normalized).length,
    invalid: rows.filter((row) => !row.normalized).length,
    possibleDuplicates: rows.filter((row) => row.possibleDuplicate).length,
  };
}

function normalizedForCreate(row: CustomerImportPreviewRow) {
  if (!row.normalized) throw new AppError("Customer row is not valid.", 422);
  return { ...Object.fromEntries(CUSTOMER_IMPORT_FIELDS.map((field) => [field, row.normalized?.[field]])), portalEnabled: false } as {
    companyName: string; city: string; address?: string; gmapLink?: string;
    pocName: string; pocPhone: string; pocEmail: string; portalEnabled: false;
  };
}

class CustomerImportService {
  async template(): Promise<Buffer> { return buildCustomerTemplate(); }

  csvTemplate(example = false): string { return buildCustomerCsvTemplate(example); }

  async previewFile(file: { buffer: Buffer; originalname: string }, actor: JWTPayload) {
    const parsed = await parseCustomerImportFile(file);
    if (!parsed.rawRows.length) throw new AppError("Add at least one customer row below the header.", 422);
    if (parsed.mappingNeeded) return { ...parsed, rows: [], summary: { total: parsed.rawRows.length, valid: 0, invalid: 0, possibleDuplicates: 0 } };
    const inputs = mapCustomerRawRows(parsed, parsed.suggestedMapping);
    const rows = await this.validateRows(inputs, actor);
    return { ...parsed, rows, summary: summarize(rows) };
  }

  async validateRows(inputs: CustomerImportInput[], actor: JWTPayload, db: ImportDb = prisma) {
    if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > CUSTOMER_IMPORT_MAX_ROWS) {
      throw new AppError(`Review between 1 and ${CUSTOMER_IMPORT_MAX_ROWS} customer rows.`, 422);
    }
    const organizationId = requireOrganizationId(actor.organizationId);
    const rows = validateCustomerImportRows(inputs);
    const nameCounts = new Map<string, number>();
    for (const row of rows) {
      if (!row.normalized) continue;
      const key = normalizeCompanyKey(row.normalized.companyName);
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
    const nameKeys = [...nameCounts.keys()].filter(Boolean);
    const existing = nameKeys.length
      ? await db.$queryRaw<{ companyName: string }[]>`
          SELECT "companyName"
          FROM "customers"
          WHERE "organizationId" = ${organizationId}
            AND "deletedAt" IS NULL
            AND LOWER(REGEXP_REPLACE(BTRIM("companyName"), '[[:space:]]+', ' ', 'g')) = ANY(${nameKeys}::text[])
        `
      : [];
    const existingNames = new Set(existing.map((customer) => normalizeCompanyKey(customer.companyName)));
    for (const row of rows) {
      if (!row.normalized) continue;
      const key = normalizeCompanyKey(row.normalized.companyName);
      row.possibleDuplicate = (nameCounts.get(key) ?? 0) > 1 || existingNames.has(key);
      if (row.possibleDuplicate) {
        row.status = "duplicate";
        row.errors.push({ field: "companyName", message: "A customer with this company name may already exist. Review it before importing; existing records will not be changed." });
        // Possible duplicates remain importable after explicit confirmation.
      }
    }
    return rows;
  }

  async commit(input: CustomerImportCommitDtoType, actor: JWTPayload, ip?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const requestHash = createHash("sha256").update(JSON.stringify(input.rows)).digest("hex");
    const result = await prisma.$transaction(async (tx) => {
      // Serialize same-tenant imports and manual customer creation around the existing plan limit guard.
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
      const previous = await tx.customerImportBatch.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new AppError("This import confirmation key was already used for different data. Start a new import review.", 409);
        return { ...(previous.result as unknown as CustomerImportSummary), replayed: true, createdCustomers: [] as { id: string; customerId: string; companyName: string }[] };
      }

      const candidateRows = await this.validateRows(input.rows as CustomerImportRowsDtoType["rows"] as CustomerImportInput[], actor, tx);
      const payloadHash = createHash("sha256").update(JSON.stringify(candidateRows.map((row) => row.normalized ?? { invalidRow: row.data, errors: row.errors }))).digest("hex");
      const matchingPayload = await tx.customerImportBatch.findFirst({
        where: { organizationId, payloadHash, idempotencyKey: { not: input.idempotencyKey } },
        orderBy: { createdAt: "desc" },
      });
      if (matchingPayload && !input.confirmRepeatAsNew) {
        throw new AppError("These customer details were imported before. Confirm only if you intend to create a separate set of customers.", 409);
      }

      const rows = candidateRows;
      const counts = summarize(rows);
      if (counts.valid === 0) throw new AppError("There are no valid customers to import. Correct the rows and try again.", 422);
      if (counts.possibleDuplicates > 0 && !input.confirmPossibleDuplicates) {
        throw new AppError("Review the possible company-name matches and confirm before importing.", 409);
      }
      if (counts.invalid > 0 && counts.valid > 0 && !input.confirmPartial) {
        throw new AppError("Some rows are invalid. Confirm importing only the valid customers, or correct the errors first.", 409);
      }

      const summary: CustomerImportSummary = {
        processed: rows.length,
        imported: 0,
        contactsCreated: 0,
        possibleDuplicates: counts.possibleDuplicates,
        invalid: counts.invalid,
        failed: 0,
        rows: [],
      };
      const createdCustomers: { id: string; customerId: string; companyName: string }[] = [];
      for (const row of rows) {
        if (!row.normalized) {
          summary.rows.push({ rowNumber: row.rowNumber, status: "invalid", errors: row.errors.map(({ field, message }) => ({ field, message })) });
          continue;
        }
        try {
          const customer = await customerService.createCustomerInTransaction(
            normalizedForCreate(row), organizationId, tx,
          );
          createdCustomers.push({ id: customer.id, customerId: customer.customerId, companyName: customer.companyName });
          summary.imported += 1;
          summary.contactsCreated += 1;
          summary.rows.push({ rowNumber: row.rowNumber, status: "imported", customerId: customer.customerId });
        } catch (error) {
          if (!(error instanceof AppError) || error.statusCode !== 403) throw error;
          summary.failed += 1;
          summary.rows.push({ rowNumber: row.rowNumber, status: "failed", errors: [{ field: "row", message: error.message }] });
        }
      }
      await tx.customerImportBatch.create({
        data: {
          organizationId,
          actorUserId: actor.id,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          payloadHash,
          result: summary as unknown as Prisma.InputJsonValue,
        },
      });
      return { ...summary, replayed: false, createdCustomers };
    }, { maxWait: 10_000, timeout: 45_000 });

    if (!result.replayed) {
      for (const customer of result.createdCustomers) {
        void AuditService.log({
          action: AuditAction.CUSTOMER_CREATED,
          entityType: "Customer",
          entityId: customer.id,
          actorName: actor.name,
          actorType: ActorType.USER,
          performedByUserId: actor.id,
          organizationId,
          detail: { customerId: customer.customerId, source: "bulk_import" },
          ipAddress: ip,
        }).catch((error) => console.error("[audit] CUSTOMER_CREATED failed:", error));
      }
    }
    const { createdCustomers: _createdCustomers, ...response } = result;
    return response;
  }

  previewFromRows(rows: CustomerImportRowsDtoType["rows"], actor: JWTPayload) {
    return this.validateRows(rows as CustomerImportInput[], actor).then(async (validated) => {
      const payloadHash = createHash("sha256").update(JSON.stringify(validated.map((row) => row.normalized ?? { invalidRow: row.data, errors: row.errors }))).digest("hex");
      const previous = await prisma.customerImportBatch.findFirst({
        where: { organizationId: requireOrganizationId(actor.organizationId), payloadHash },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      return { rows: validated, summary: summarize(validated), previouslyImported: Boolean(previous) };
    });
  }
}

export { CUSTOMER_IMPORT_FIELDS, CUSTOMER_IMPORT_HEADERS, CUSTOMER_IMPORT_MAX_BYTES, CUSTOMER_IMPORT_MAX_ROWS };
export default new CustomerImportService();
