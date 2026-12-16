import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildVendorCsv, buildVendorWorkbook, parseVendorFile, validateVendorRows } from "./import-utils.mts";

const valid = { rowNumber: 2, code: " vnd-1 ", name: "Example Services", contactPerson: "Asha Rao",
  email: "PRIMARY@example.test", additionalEmails: "backup@example.test;PRIMARY@example.test",
  serviceCategories: "HVAC;Electrical", phone: "+91 9876543210", isActive: "false" };

describe("Vendor import files and validation", () => {
  it("parses the example CSV and generated Excel template", async () => {
    const csv = await parseVendorFile({ originalname: "vendors.csv", buffer: Buffer.from(buildVendorCsv(true)) });
    expect(csv.mappingNeeded).toBe(false);
    expect(csv.rawRows).toHaveLength(1);
    const xlsx = await parseVendorFile({ originalname: "template.xlsx", buffer: await buildVendorWorkbook() });
    expect(xlsx.headers).toHaveLength(10);
    expect(xlsx.mappingNeeded).toBe(false);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Vendors");
    sheet.addRow(["Vendor Code", "Vendor Name", "Contact Person", "Primary Email", "Active"]);
    sheet.addRow(["VND-1", "Example Services", "Asha Rao", "asha@example.test", false]);
    const populated = await parseVendorFile({ originalname: "vendors.xlsx", buffer: Buffer.from(await workbook.xlsx.writeBuffer()) });
    expect(populated.rawRows[0].values).toEqual(["VND-1", "Example Services", "Asha Rao", "asha@example.test", "false"]);
  });
  it("requests mapping for missing or repeated headings", async () => {
    const result = await parseVendorFile({ originalname: "v.csv", buffer: Buffer.from("Vendor Code,Code,Company,Email\nV1,V2,Acme,a@example.test") });
    expect(result.mappingNeeded).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
    const optional = await parseVendorFile({ originalname: "v.csv",
      buffer: Buffer.from("Vendor Code,Vendor Name,Contact Person,Primary Email,Telephone\nV1,Acme,Asha,a@example.test,123") });
    expect(optional.mappingNeeded).toBe(true);
  });
  it("normalizes contacts and detects invalid, duplicate and unsafe values", () => {
    const [row] = validateVendorRows([valid], new Set());
    expect(row.status).toBe("valid");
    expect(row.normalized).toMatchObject({ code: "VND-1", email: "primary@example.test", isActive: false,
      additionalEmails: ["backup@example.test"], serviceCategories: ["HVAC", "Electrical"] });
    expect(validateVendorRows([valid, { ...valid, rowNumber: 3 }], new Set()).map(r => r.status)).toEqual(["duplicate", "duplicate"]);
    expect(validateVendorRows([valid], new Set(["VND-1"]))[0].status).toBe("duplicate");
    const shared = validateVendorRows([valid, { ...valid, rowNumber: 3, code: "VND-2" }], new Set());
    expect(shared.map(r => r.status)).toEqual(["valid", "valid"]);
    expect(shared[0].warnings[0]).toContain("email is shared");
    expect(validateVendorRows([valid], new Set(), new Set(["primary@example.test"]))[0].warnings).toHaveLength(1);
    expect(validateVendorRows([{ ...valid, email: "invalid", name: "=1+1" }], new Set())[0].status).toBe("invalid");
    expect(validateVendorRows([{ rowNumber: 2 }], new Set())[0].errors.length).toBeGreaterThan(0);
  });
  it("rejects oversized, malformed and unsafe workbooks", async () => {
    await expect(parseVendorFile({ originalname: "v.csv", buffer: Buffer.alloc(3 * 1024 * 1024 + 1) })).rejects.toThrow();
    await expect(parseVendorFile({ originalname: "v.xlsx", buffer: Buffer.from("not a workbook") })).rejects.toThrow();
    await expect(parseVendorFile({ originalname: "v.csv", buffer: Buffer.from('Code,Name\n"unclosed') })).rejects.toThrow();
    const wb = new ExcelJS.Workbook(); const sheet = wb.addWorksheet("Vendors");
    sheet.addRow(["Vendor Code", "Vendor Name", "Contact Person", "Primary Email", "Active"]);
    sheet.addRow(["V1", { formula: "1+1", result: 2 }, "Asha", "a@example.test", false]);
    const parsed = await parseVendorFile({ originalname: "v.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) });
    expect(parsed.rawRows[0].issues.length).toBeGreaterThan(0);
    expect(parsed.rawRows[0].values[4]).toBe("false");
    await expect(parseVendorFile({ originalname: "v.csv", buffer: Buffer.from("Code\n" + "x\n".repeat(101)) })).rejects.toThrow();
  });
});
