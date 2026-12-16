import ExcelJS from "exceljs";
import { AppError } from "@/middlewares/error.middleware.mts";
import { assertSafeWorkbookArchive } from "../users/import-utils.mts";
import {
  CreateCustomerDto,
  isGoogleMapsUrl,
} from "./dto.mts";

export const CUSTOMER_IMPORT_MAX_BYTES = 3 * 1024 * 1024;
export const CUSTOMER_IMPORT_MAX_ROWS = 100;
export const CUSTOMER_IMPORT_FIELDS = [
  "companyName",
  "city",
  "address",
  "gmapLink",
  "pocName",
  "pocPhone",
  "pocEmail",
] as const;
export type CustomerImportField = (typeof CUSTOMER_IMPORT_FIELDS)[number];

export const CUSTOMER_IMPORT_HEADERS: Record<CustomerImportField, string> = {
  companyName: "Company Name",
  city: "City",
  address: "Office Address",
  gmapLink: "Google Maps Link",
  pocName: "Contact Person Name",
  pocPhone: "Mobile Number",
  pocEmail: "Email Address",
};

const REQUIRED_FIELDS: CustomerImportField[] = [
  "companyName", "city", "pocName", "pocPhone", "pocEmail",
];

const HEADER_ALIASES: Record<string, CustomerImportField> = {
  company: "companyName", companyname: "companyName", organization: "companyName",
  organisation: "companyName", businessname: "companyName", customername: "companyName",
  city: "city", town: "city", officeaddress: "address", address: "address",
  businessaddress: "address", googlemaps: "gmapLink", googlemapslink: "gmapLink",
  maplink: "gmapLink", locationlink: "gmapLink", mapsurl: "gmapLink",
  contactpersonname: "pocName", contactperson: "pocName", pocname: "pocName",
  contactname: "pocName", primarycontact: "pocName", primarycontactname: "pocName", poccontactname: "pocName",
  mobileno: "pocPhone", mobilenumber: "pocPhone", phone: "pocPhone",
  phonenumber: "pocPhone", pocphone: "pocPhone", contactnumber: "pocPhone",
  contactno: "pocPhone", pocmobile: "pocPhone", email: "pocEmail", emailaddress: "pocEmail",
  emailid: "pocEmail", pocemail: "pocEmail", contactemail: "pocEmail", officialemail: "pocEmail", officialemailaddress: "pocEmail",
};

export type CustomerImportInput = {
  rowNumber: number;
  companyName?: unknown;
  city?: unknown;
  address?: unknown;
  gmapLink?: unknown;
  pocName?: unknown;
  pocPhone?: unknown;
  pocEmail?: unknown;
  parserIssues?: string[];
};

export type CustomerImportPreviewRow = {
  rowNumber: number;
  data: Record<CustomerImportField, string>;
  normalized?: Record<string, unknown>;
  status: "valid" | "invalid" | "duplicate";
  errors: { field: CustomerImportField | "row"; message: string }[];
  possibleDuplicate: boolean;
  parserIssues?: string[];
};

export function canonicalHeader(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function customerFieldForHeader(value: string): CustomerImportField | undefined {
  return HEADER_ALIASES[canonicalHeader(value)];
}

export function normalizeCompanyKey(value: unknown): string {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
}

export function decodeCsv(buffer: Buffer): string {
  try {
    if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
      return new TextDecoder("utf-16le", { fatal: true }).decode(buffer.subarray(2));
    }
    if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
      const bytes = Buffer.from(buffer.subarray(2));
      for (let index = 0; index + 1 < bytes.length; index += 2) {
        const first = bytes[index]; bytes[index] = bytes[index + 1]; bytes[index + 1] = first;
      }
      return new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
  } catch {
    throw new AppError("The file encoding is not supported. Save it as UTF-8 CSV or XLSX.", 422);
  }
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') { quoted = false; closedQuote = true; }
      else cell += char;
      continue;
    }
    if (closedQuote && char !== "," && char !== "\n" && char !== "\r" && char !== " " && char !== "\t") {
      throw new AppError("The CSV has characters after a quoted value. Check the file formatting.", 422);
    }
    if (char === '"') {
      if (cell.length > 0 && !/^\s*$/.test(cell)) throw new AppError("The CSV contains a quote in an unquoted value.", 422);
      cell = "";
      quoted = true;
      closedQuote = false;
    } else if (char === ",") { row.push(cell); cell = ""; closedQuote = false; }
    else if (char === "\n" || char === "\r") {
      row.push(cell); rows.push(row); row = []; cell = ""; closedQuote = false;
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else if (!closedQuote) cell += char;
  }
  if (quoted) throw new AppError("The CSV contains an unclosed quoted value.", 422);
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function cellText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const cell = value as { formula?: unknown; sharedFormula?: unknown; result?: unknown; text?: unknown; hyperlink?: unknown; richText?: { text: string }[] };
    if (cell.formula || cell.sharedFormula) return "[UNSAFE_FORMULA]";
    if (Array.isArray(cell.richText)) return cell.richText.map((part) => part.text).join("");
    if (typeof cell.hyperlink === "string") return cell.hyperlink;
    if (cell.text != null) return String(cell.text);
    if (cell.result != null) return String(cell.result);
    return "[UNSUPPORTED_CELL]";
  }
  if (typeof value === "boolean") return "[UNSUPPORTED_CELL]";
  if (typeof value === "number" && !Number.isSafeInteger(value)) return "[UNSAFE_NUMBER]";
  return String(value);
}

export type ParsedCustomerFile = {
  headers: string[];
  rawRows: { rowNumber: number; values: string[]; issues: string[] }[];
  suggestedMapping: (CustomerImportField | "ignore")[];
  mappingNeeded: boolean;
  warnings: string[];
};

export async function parseCustomerImportFile(file: { buffer: Buffer; originalname: string }): Promise<ParsedCustomerFile> {
  if (file.buffer.length > CUSTOMER_IMPORT_MAX_BYTES) throw new AppError("Choose a file smaller than 3 MB.", 413);
  const extension = file.originalname.toLowerCase().split(".").pop();
  let matrix: string[][];
  if (extension === "csv") {
    matrix = parseCsv(decodeCsv(file.buffer));
  } else if (extension === "xlsx") {
    assertSafeWorkbookArchive(file.buffer);
    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(file.buffer as never); }
    catch { throw new AppError("This Excel workbook could not be opened. Save it as .xlsx and try again.", 422); }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new AppError("The workbook has no customer import sheet.", 422);
    if (sheet.rowCount > CUSTOMER_IMPORT_MAX_ROWS + 1000) throw new AppError("Keep the customer sheet to 100 records or fewer.", 422);
    const headerRow = sheet.getRow(1);
    const headerCells = Array.from({ length: sheet.columnCount }, (_, index) => cellText(headerRow.getCell(index + 1).value).trim());
    while (headerCells.length && !headerCells.at(-1)) headerCells.pop();
    const headers = headerCells;
    matrix = [headers];
    for (let number = 2; number <= sheet.rowCount; number += 1) {
      const row = sheet.getRow(number);
      matrix.push(Array.from({ length: Math.max(headers.length, sheet.columnCount) }, (_, index) => cellText(row.getCell(index + 1).value)));
    }
  } else {
    throw new AppError("Choose a .xlsx or .csv file.", 415);
  }

  const inputHeaders = (matrix.shift() ?? []).map((header) => header.trim());
  const correctionReport = canonicalHeader(inputHeaders[0] ?? "") === "sourcerow"
    && canonicalHeader(inputHeaders.at(-1) ?? "") === "correctionneeded";
  const headers = correctionReport ? inputHeaders.slice(1, -1) : inputHeaders;
  if (!headers.some(Boolean)) throw new AppError("The file must have a header row.", 422);
  const suggestions = headers.map((header) => customerFieldForHeader(header) ?? "ignore");
  const seen = new Set<CustomerImportField>();
  let duplicateHeader = false;
  const suggestionsSafe = suggestions.map((field) => {
    if (field === "ignore") return field;
    if (seen.has(field)) { duplicateHeader = true; return "ignore"; }
    seen.add(field);
    return field;
  });
  const requiredMapped = REQUIRED_FIELDS.every((field) => suggestionsSafe.includes(field));
  const mappingNeeded = duplicateHeader || !requiredMapped;
  const rawRows = matrix.map((values, index) => {
    const sourceRow = correctionReport ? Number(values[0]) : NaN;
    const dataValues = correctionReport ? values.slice(1, -1) : values;
    const issues: string[] = [];
    if ((!correctionReport && values.slice(headers.length).some((value) => value.trim() !== "")) || values.slice(0, headers.length).some((value, column) => !headers[column]?.trim() && value.trim() !== "")) {
      issues.push("This row has values without a matching header. Check for an extra comma or column.");
    }
    if (dataValues.some((value) => value === "[UNSAFE_FORMULA]")) issues.push("Formula cells are not accepted. Replace them with plain values.");
    if (dataValues.some((value) => value === "[UNSAFE_NUMBER]")) issues.push("A numeric cell exceeds Excel's safe integer range. Format it as text and enter the value again.");
    if (dataValues.some((value) => value === "[UNSUPPORTED_CELL]")) issues.push("This row contains an unsupported Excel cell type. Replace it with plain text or a number.");
    const correctionRow = correctionReport && Number.isInteger(sourceRow) && sourceRow >= 2 ? sourceRow : index + 2;
    const restoredValues = correctionReport ? dataValues.map(restoreFormulaSafePrefix) : dataValues;
    return { rowNumber: correctionRow, values: restoredValues.slice(0, headers.length), issues };
  }).filter((row) => row.values.some((value) => value.trim() !== "") || row.issues.length > 0);
  if (rawRows.length > CUSTOMER_IMPORT_MAX_ROWS) throw new AppError(`Import is limited to ${CUSTOMER_IMPORT_MAX_ROWS} customer rows.`, 422);
  const warnings: string[] = [];
  if (duplicateHeader) warnings.push("Two or more columns match the same customer field. Choose one or ignore a column.");
  return { headers, rawRows, suggestedMapping: suggestionsSafe, mappingNeeded, warnings };
}

export function mapCustomerRawRows(parsed: ParsedCustomerFile, mapping: (CustomerImportField | "ignore")[]): CustomerImportInput[] {
  if (mapping.length !== parsed.headers.length) throw new AppError("Match each column to a customer field or choose Do not import.", 422);
  const used = new Set<CustomerImportField>();
  for (const field of mapping) {
    if (field === "ignore") continue;
    if (!CUSTOMER_IMPORT_FIELDS.includes(field) || used.has(field)) throw new AppError("Each customer field can be mapped from only one column.", 422);
    used.add(field);
  }
  for (const field of REQUIRED_FIELDS) if (!used.has(field)) throw new AppError(`${CUSTOMER_IMPORT_HEADERS[field]} must be mapped.`, 422);
  return parsed.rawRows.map((row) => {
    const result: Record<string, unknown> = { rowNumber: row.rowNumber, parserIssues: row.issues };
    mapping.forEach((field, index) => { if (field !== "ignore") result[field] = row.values[index] ?? ""; });
    return result as CustomerImportInput;
  });
}

function asText(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).normalize("NFKC").replace(/\u0000/g, "").trim();
}

export function validateCustomerImportRows(inputs: CustomerImportInput[]): CustomerImportPreviewRow[] {
  return inputs.map((input, index) => {
    const rowNumber = Number.isInteger(input.rowNumber) && input.rowNumber > 0 ? input.rowNumber : index + 2;
    const data = Object.fromEntries(CUSTOMER_IMPORT_FIELDS.map((field) => [field, asText(input[field])])) as Record<CustomerImportField, string>;
    const errors: CustomerImportPreviewRow["errors"] = (input.parserIssues ?? []).map((message) => ({ field: "row", message }));
    const parsed = CreateCustomerDto.safeParse({ ...data, portalEnabled: false });
    let normalized: Record<string, unknown> | undefined;
    if (parsed.success) {
      normalized = parsed.data as unknown as Record<string, unknown>;
      for (const field of CUSTOMER_IMPORT_FIELDS) {
        const value = parsed.data[field as keyof typeof parsed.data];
        if (typeof value === "string") data[field] = value;
      }
    } else {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as CustomerImportField;
        if (CUSTOMER_IMPORT_FIELDS.includes(field)) errors.push({ field, message: issue.message });
      }
    }
    if (data.gmapLink && !isGoogleMapsUrl(data.gmapLink)) {
      if (!errors.some((error) => error.field === "gmapLink")) errors.push({ field: "gmapLink", message: "Use a secure Google Maps link." });
      normalized = undefined;
    }
    return { rowNumber, data, normalized, status: errors.length ? "invalid" : "valid", errors, possibleDuplicate: false, parserIssues: input.parserIssues ?? [] };
  });
}

export function buildCustomerTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SupportMI";
  const customerSheet = workbook.addWorksheet("Customers");
  customerSheet.columns = CUSTOMER_IMPORT_FIELDS.map((field) => ({ header: CUSTOMER_IMPORT_HEADERS[field], key: field, width: field === "address" ? 38 : field === "gmapLink" || field === "pocEmail" ? 34 : 24, style: field === "pocPhone" ? { numFmt: "@" } : {} }));
  customerSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  customerSheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF701A40" } };
  customerSheet.views = [{ state: "frozen", ySplit: 1 }];
  const instructions = workbook.addWorksheet("Instructions");
  instructions.columns = [{ header: "Customer import guide", key: "guide", width: 110 }];
  [
    ["Required: Company Name, City, Contact Person Name, Mobile Number, Email Address."],
    ["Optional: Office Address and Google Maps Link. Leave optional cells blank when unknown."],
    ["Indian mobile formats accepted: 9876543210, +91 9876543210, +919876543210, 919876543210, 98765 43210, 98765-43210."],
    ["Company names are not unique. Possible exact company-name matches will be shown for review; existing customers are never overwritten."],
    ["Use HTTPS Google Maps links such as https://maps.app.goo.gl/... or https://www.google.com/maps/... ."],
    ["Keep the Customers sheet to 100 records and the file under 3 MB. Remove sample rows before importing."],
  ].forEach(([guide]) => instructions.addRow({ guide }));
  const examples = workbook.addWorksheet("Example data");
  examples.columns = customerSheet.columns.map((column) => ({ header: column.header, key: column.key, width: column.width, style: column.style }));
  examples.addRow({ companyName: "Aarav Engineering Pvt. Ltd.", city: "Pune", address: "Plot 12, Industrial Estate\nPune, Maharashtra", gmapLink: "https://www.google.com/maps/search/?api=1&query=Pune%2C%20Maharashtra", pocName: "Aarav Kulkarni", pocPhone: "9876543210", pocEmail: "aarav@example.com" });
  examples.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  examples.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF701A40" } };
  examples.getColumn("pocPhone").numFmt = "@";
  examples.getColumn("address").alignment = { wrapText: true, vertical: "top" };
  return workbook.xlsx.writeBuffer().then((buffer) => Buffer.from(buffer));
}

export function buildCustomerCsvTemplate(includeExample = false): string {
  const headers = CUSTOMER_IMPORT_FIELDS.map((field) => CUSTOMER_IMPORT_HEADERS[field]);
  const rows = [headers];
  if (includeExample) rows.push(["Aarav Engineering Pvt. Ltd.", "Pune", "Plot 12, Industrial Estate\nPune, Maharashtra", "https://www.google.com/maps/search/?api=1&query=Pune%2C%20Maharashtra", "Aarav Kulkarni", "9876543210", "aarav@example.com"]);
  return rows.map((row) => row.map(csvSafeCell).join(",")).join("\r\n") + "\r\n";
}

function csvSafeCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function restoreFormulaSafePrefix(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

export function buildCustomerImportErrorCsv(rows: CustomerImportPreviewRow[]): string {
  const header = ["Source Row", ...CUSTOMER_IMPORT_FIELDS.map((field) => CUSTOMER_IMPORT_HEADERS[field]), "Correction Needed"];
  const lines = [header, ...rows.filter((row) => row.errors.length > 0).map((row) => [
    row.rowNumber,
    ...CUSTOMER_IMPORT_FIELDS.map((field) => row.data[field]),
    row.errors.map((error) => `${error.field === "row" ? "Row" : CUSTOMER_IMPORT_HEADERS[error.field]}: ${error.message}`).join(" | "),
  ])];
  return lines.map((line) => line.map(csvSafeCell).join(",")).join("\r\n") + "\r\n";
}

