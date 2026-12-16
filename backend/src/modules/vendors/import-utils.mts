import ExcelJS from "exceljs";
import { inflateRawSync } from "node:zlib";
import { AppError } from "@/middlewares/error.middleware.mts";
import { canonicalHeader, decodeCsv, parseCsv, cellText } from "../customer/import-utils.mts";
import { assertSafeWorkbookArchive } from "../users/import-utils.mts";
import { createVendorSchema } from "./dto.mts";

export const VENDOR_IMPORT_MAX_BYTES = 3 * 1024 * 1024;
export const VENDOR_IMPORT_MAX_ROWS = 100;
export const VENDOR_FIELDS = [
  "code", "name", "contactPerson", "email", "additionalEmails", "phone",
  "serviceCategories", "address", "remarks", "isActive",
] as const;
export type VendorField = typeof VENDOR_FIELDS[number];
export const VENDOR_HEADERS: Record<VendorField, string> = {
  code: "Vendor Code", name: "Vendor Name", contactPerson: "Contact Person", email: "Primary Email",
  additionalEmails: "Additional Emails", phone: "Phone", serviceCategories: "Service Categories",
  address: "Address", remarks: "Remarks", isActive: "Active",
};
const required: VendorField[] = ["code", "name", "contactPerson", "email"];
const aliases: Record<string, VendorField> = {
  vendorcode: "code", code: "code", vendorid: "code", vendorname: "name", name: "name",
  companyname: "name", contactperson: "contactPerson", contactname: "contactPerson",
  primaryemail: "email", email: "email", emailaddress: "email", contactemail: "email",
  additionalemails: "additionalEmails", authorizedemails: "additionalEmails",
  phone: "phone", phonenumber: "phone", mobile: "phone", servicecategories: "serviceCategories",
  categories: "serviceCategories", address: "address", remarks: "remarks", notes: "remarks",
  active: "isActive", isactive: "isActive", status: "isActive",
};
export type VendorInput = { rowNumber: number; parserIssues?: string[] } & Partial<Record<VendorField, unknown>>;
export type VendorPreviewRow = {
  rowNumber: number; data: Record<VendorField, string>; parserIssues: string[];
  normalized?: ReturnType<typeof createVendorSchema.parse>;
  status: "valid" | "invalid" | "duplicate";
  errors: { field: VendorField | "row"; message: string }[];
  warnings: string[];
};

function assertSafeVendorWorkbook(buffer: Buffer) {
  assertSafeWorkbookArchive(buffer);
  let end = buffer.length - 22;
  while (end >= Math.max(0, buffer.length - 65_557) && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new AppError("Invalid Excel archive.", 422);
  const count = buffer.readUInt16LE(end + 10);
  const central = buffer.readUInt32LE(end + 16);
  let offset = central;
  const names = new Set<string>();
  const invalid = () => new AppError("This Excel workbook contains unsupported or malformed archive entries.", 422);
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end) throw invalid();
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const expanded = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if ((flags & 1) || ![0, 8].includes(method) || names.has(name) ||
        /(?:vbaProject|externalLinks\/|embeddings\/)/i.test(name) ||
        local + 30 > central || buffer.readUInt32LE(local) !== 0x04034b50) throw invalid();
    names.add(name);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (start + compressed > central) throw invalid();
    try {
      const bytes = buffer.subarray(start, start + compressed);
      const content = method === 8 ? inflateRawSync(bytes, { maxOutputLength: Math.max(1, expanded) }) : bytes;
      if (content.length !== expanded) throw invalid();
    } catch { throw invalid(); }
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

export async function parseVendorFile(file: { buffer: Buffer; originalname: string }) {
  if (file.buffer.length > VENDOR_IMPORT_MAX_BYTES) throw new AppError("Choose a file smaller than 3 MB.", 413);
  const ext = file.originalname.toLowerCase().split(".").pop();
  let matrix: string[][];
  if (ext === "csv") {
    const text = decodeCsv(file.buffer);
    if ((text.match(/[,\n\r]/g)?.length ?? 0) > 10000) throw new AppError("The CSV contains too many cells.", 422);
    matrix = parseCsv(text);
  } else if (ext === "xlsx") {
    assertSafeVendorWorkbook(file.buffer);
    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(file.buffer as never); }
    catch { throw new AppError("This workbook could not be opened. Save it as XLSX and try again.", 422); }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new AppError("The workbook has no worksheet.", 422);
    if (sheet.columnCount > 32 || sheet.rowCount > VENDOR_IMPORT_MAX_ROWS + 1) {
      throw new AppError("Use at most 100 rows and 32 columns.", 422);
    }
    matrix = Array.from({ length: sheet.rowCount }, (_, i) =>
      Array.from({ length: sheet.columnCount }, (_, j) => {
        const value = sheet.getRow(i + 1).getCell(j + 1).value;
        const header = cellText(sheet.getRow(1).getCell(j + 1).value);
        return i > 0 && aliases[canonicalHeader(header)] === "isActive" && typeof value === "boolean"
          ? String(value) : cellText(value);
      }));
  } else throw new AppError("Choose a .csv or .xlsx file.", 415);
  const headers = (matrix.shift() ?? []).map(v => v.trim());
  if (!headers.some(Boolean) || headers.length > 32) throw new AppError("Provide a header row with at most 32 columns.", 422);
  const seen = new Set<VendorField>();
  let duplicateHeader = false;
  const suggestedMapping = headers.map(h => {
    const field = aliases[canonicalHeader(h)];
    if (!field) return "ignore" as const;
    if (seen.has(field)) { duplicateHeader = true; return "ignore" as const; }
    seen.add(field); return field;
  });
  const rawRows = matrix.map((values, i) => {
    const issues: string[] = [];
    if (values.slice(headers.length).some(v => v.trim()) || values.some((v, j) => !headers[j] && v.trim())) {
      issues.push("This row has values without a matching header.");
    }
    if (values.some(v => /^\[(UNSAFE_FORMULA|UNSAFE_NUMBER|UNSUPPORTED_CELL)\]$/.test(v))) {
      issues.push("Replace formula or unsupported Excel cells with plain text.");
    }
    return { rowNumber: i + 2, values: values.slice(0, headers.length), issues };
  }).filter(row => row.issues.length || row.values.some(v => v.trim()));
  if (rawRows.length > VENDOR_IMPORT_MAX_ROWS) throw new AppError("Import is limited to 100 vendor rows.", 422);
  return { headers, rawRows, suggestedMapping, mappingNeeded: duplicateHeader ||
    headers.some(h => Boolean(h) && !aliases[canonicalHeader(h)]) || required.some(f => !seen.has(f)),
    warnings: duplicateHeader ? ["Some columns match the same vendor field. Choose one or ignore it."] : [] };
}

function text(value: unknown) {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value).normalize("NFKC").replace(/\u0000/g, "").trim() : "";
}
const splitList = (value: string) => [...new Set(value.split(";").map(v => v.trim()).filter(Boolean))];

export function validateVendorRows(inputs: VendorInput[], existingCodes: Set<string>, existingEmails = new Set<string>()): VendorPreviewRow[] {
  const codes = new Map<string, number>();
  const emails = new Map<string, number>();
  for (const row of inputs) {
    const code = text(row.code).toUpperCase();
    if (code) codes.set(code, (codes.get(code) ?? 0) + 1);
    const email = text(row.email).toLowerCase();
    if (email) emails.set(email, (emails.get(email) ?? 0) + 1);
  }
  return inputs.map(input => {
    const data = Object.fromEntries(VENDOR_FIELDS.map(f => [f, text(input[f])])) as Record<VendorField, string>;
    const errors: VendorPreviewRow["errors"] = (input.parserIssues ?? []).map(message => ({ field: "row", message }));
    const warnings: string[] = [];
    for (const field of VENDOR_FIELDS) {
      const value = data[field];
      if (/^\[(UNSAFE_FORMULA|UNSAFE_NUMBER|UNSUPPORTED_CELL)\]$/.test(value) ||
          (/^[\s\u0000-\u001f]*[=+@-]/.test(value) && !(field === "phone" && /^\+[\d ()-]+$/.test(value)))) {
        errors.push({ field, message: "Use plain text without spreadsheet formulas." });
      }
    }
    const active = data.isActive.toLowerCase();
    if (active && !["true", "false", "yes", "no", "active", "inactive", "1", "0"].includes(active)) {
      errors.push({ field: "isActive", message: "Use true or false for Active." });
    }
    const parsed = createVendorSchema.safeParse({
      ...data, additionalEmails: splitList(data.additionalEmails), serviceCategories: splitList(data.serviceCategories),
      isActive: !["false", "no", "inactive", "0"].includes(active),
    });
    if (!parsed.success) for (const issue of parsed.error.issues) {
      const field = issue.path[0] as VendorField;
      errors.push({ field: VENDOR_FIELDS.includes(field) ? field : "row", message: issue.message });
    }
    const normalized = parsed.success && !errors.length ? {
      ...parsed.data, additionalEmails: [...new Set(parsed.data.additionalEmails.filter(e => e !== parsed.data.email))],
      serviceCategories: [...new Set(parsed.data.serviceCategories)],
    } : undefined;
    const code = normalized?.code ?? data.code.toUpperCase();
    const duplicate = Boolean(code && ((codes.get(code) ?? 0) > 1 || existingCodes.has(code)));
    if (duplicate) warnings.push("Vendor code already exists or occurs more than once. This row will be skipped.");
    const email = data.email.toLowerCase();
    if (email && (existingEmails.has(email) || (emails.get(email) ?? 0) > 1)) {
      warnings.push("Primary email is shared by another vendor or row. Review before importing.");
    }
    return { rowNumber: input.rowNumber, data, parserIssues: input.parserIssues ?? [], normalized,
      status: errors.length ? "invalid" : duplicate ? "duplicate" : "valid", errors, warnings };
  });
}

export function buildVendorCsv(example = false) {
  const rows: string[][] = [VENDOR_FIELDS.map(f => VENDOR_HEADERS[f])];
  if (example) rows.push(["VND-001", "Example Services", "Asha Rao", "primary@example.test",
    "backup@example.test;ops@example.test", "+91 9876543210", "Electrical;HVAC", "Pune", "", "true"]);
  return rows.map(row => row.map(value => `"${value.replaceAll('"', '""')}"`).join(",")).join("\r\n") + "\r\n";
}

export async function buildVendorWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SupportMi";
  const sheet = workbook.addWorksheet("Vendors");
  sheet.columns = VENDOR_FIELDS.map(f => ({ header: VENDOR_HEADERS[f], key: f, width: 24, style: { numFmt: "@" } }));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF701A40" } };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const guide = workbook.addWorksheet("Instructions");
  guide.addRows([
    ["Required", "Vendor Code, Vendor Name, Contact Person, Primary Email"],
    ["Optional", "Additional Emails, Phone, Service Categories, Address, Remarks, Active"],
    ["Lists", "Separate additional emails and service categories with semicolons."],
    ["Active", "Use true or false. Blank defaults to true."],
    ["Limits", "Maximum 100 rows and 3 MB. Existing codes are skipped."],
  ]);
  guide.getColumn(1).width = 20; guide.getColumn(2).width = 80;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
