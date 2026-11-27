import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  buildCustomerCsvTemplate,
  buildCustomerImportErrorCsv,
  buildCustomerTemplate,
  mapCustomerRawRows,
  parseCustomerImportFile,
  validateCustomerImportRows,
} from "./import-utils.mts";

const requiredCsv = "Company Name,City,Contact Person Name,Mobile Number,Email Address";

describe("customer import templates and validation", () => {
  it("creates a blank import sheet and separate instructions and examples", async () => {
    const bytes = await buildCustomerTemplate();
    const parsed = await parseCustomerImportFile({ buffer: bytes, originalname: "supportmi-customers-template.xlsx" });
    expect(parsed.headers).toEqual(["Company Name", "City", "Office Address", "Google Maps Link", "Contact Person Name", "Mobile Number", "Email Address"]);
    expect(parsed.rawRows).toHaveLength(0);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as never);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Customers", "Instructions", "Example data"]);
    expect(workbook.worksheets[2].rowCount).toBeGreaterThan(1);
    expect(workbook.worksheets[0].getColumn(6).numFmt).toBe("@");
    expect(workbook.worksheets[2].getCell("F2").value).toBe("9876543210");
  });

  it("keeps the CSV template blank and imports a quoted multiline address with aliases and reordered fields", async () => {
    const blank = await parseCustomerImportFile({ buffer: Buffer.from(`\uFEFF${buildCustomerCsvTemplate()}`), originalname: "template.csv" });
    expect(blank.rawRows).toHaveLength(0);
    const csv = 'Official Email,Contact Number,Contact Person,Customer Name,City,Address\r\nasha@example.com,+91 98765-43210,Asha,"Asha & Sons, Pvt. Ltd.",Pune,"Plot 3, Estate\nPune"';
    const parsed = await parseCustomerImportFile({ buffer: Buffer.from(csv), originalname: "customers.csv" });
    expect(parsed.mappingNeeded).toBe(false);
    const inputs = mapCustomerRawRows(parsed, parsed.suggestedMapping);
    const [row] = validateCustomerImportRows(inputs);
    expect(row.status).toBe("valid");
    expect(row.data.companyName).toBe("Asha & Sons, Pvt. Ltd.");
    expect(row.data.address).toBe("Plot 3, Estate\nPune");
    expect(row.data.pocPhone).toBe("9876543210");
    expect(row.data.pocEmail).toBe("asha@example.com");
  });

  it.each(["9876543210", "+919876543210", "+91 9876543210", "919876543210", "98765 43210", "98765-43210"])("normalizes Indian mobile %s", (mobile) => {
    const rows = validateCustomerImportRows([{ rowNumber: 2, companyName: "Racca Services", city: "Pune", pocName: "Khyati Racca", pocPhone: mobile, pocEmail: " KHYATI@Example.com " }]);
    expect(rows[0].status).toBe("valid");
    expect(rows[0].data.pocPhone).toBe("9876543210");
    expect(rows[0].data.pocEmail).toBe("khyati@example.com");
  });

  it("rejects duplicated country codes, unsafe map URLs, and malformed CSV quotes", async () => {
    const row = validateCustomerImportRows([{ rowNumber: 2, companyName: "Racca Services", city: "Pune", pocName: "Khyati", pocPhone: "+91+919876543210", pocEmail: "khyati@example.com", gmapLink: "https://maps.google.com.evil.test/maps" }])[0];
    expect(row.status).toBe("invalid");
    expect(row.errors.some((error) => error.field === "pocPhone")).toBe(true);
    expect(row.errors.some((error) => error.field === "gmapLink")).toBe(true);
    expect(validateCustomerImportRows([{ rowNumber: 2, companyName: "Asha", city: "Pune", pocName: "Asha", pocPhone: "9876543210", pocEmail: "asha@example.com", gmapLink: "https://user:pass@maps.app.goo.gl/abc" }])[0].errors.some((error) => error.field === "gmapLink")).toBe(true);
    await expect(parseCustomerImportFile({ buffer: Buffer.from(`${requiredCsv}\nAsha,Pune,Asha,9876543210,asha@example.com,"unfinished`), originalname: "bad.csv" })).rejects.toThrow(/unclosed quoted/i);
    await expect(parseCustomerImportFile({ buffer: Buffer.from(`${requiredCsv}\nAsha"oops,Pune,Asha,9876543210,asha@example.com`), originalname: "bad.csv" })).rejects.toThrow(/quote in an unquoted/i);
  });

  it("flags duplicate/ambiguous headers and retains rows with extra values for correction", async () => {
    const parsed = await parseCustomerImportFile({
      buffer: Buffer.from("Company Name,Customer Name,City,Contact Person Name,Mobile Number,Email Address\nAsha,Asha,Pune,Asha,9876543210,asha@example.com,unexpected"),
      originalname: "ambiguous.csv",
    });
    expect(parsed.mappingNeeded).toBe(true);
    expect(parsed.rawRows).toHaveLength(1);
    expect(parsed.rawRows[0].issues.join(" ")).toMatch(/extra comma or column/i);
  });

  it("rejects malformed workbooks and files above the upload bound", async () => {
    await expect(parseCustomerImportFile({ buffer: Buffer.alloc(64), originalname: "broken.xlsx" })).rejects.toThrow(/not a valid workbook/i);
    await expect(parseCustomerImportFile({ buffer: Buffer.alloc(3 * 1024 * 1024 + 1), originalname: "large.csv" })).rejects.toThrow(/smaller than 3 MB/i);
  });

  it("keeps formula and unsupported Excel cells visible as row errors", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Customers");
    sheet.addRow(["Company Name", "City", "Contact Person Name", "Mobile Number", "Email Address"]);
    sheet.addRow(["Asha Engineering", "Pune", "Asha Mehta", { formula: "9876543210+0" }, "asha@example.com"]);
    sheet.getCell("B2").value = true;
    const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = await parseCustomerImportFile({ buffer: bytes, originalname: "customers.xlsx" });
    expect(parsed.rawRows[0].issues.join(" ")).toMatch(/Formula cells are not accepted/i);
    expect(parsed.rawRows[0].issues.join(" ")).toMatch(/unsupported Excel cell type/i);
  });

  it("produces a re-importable correction report with formula-safe cell values", () => {
    const [invalid] = validateCustomerImportRows([{
      rowNumber: 2, companyName: "=HYPERLINK(\"https://example.test\")", city: "Pune",
      pocName: "Asha Mehta", pocPhone: "bad", pocEmail: "asha@example.com",
    }]);
    const report = buildCustomerImportErrorCsv([invalid]);
    expect(report.split("\r\n")[0]).toContain("Company Name");
    expect(report).toContain('"bad"');
    expect(report).toContain("Mobile Number: Must be a valid Indian mobile number");
    expect(report).toContain("'=HYPERLINK");
  });

  it("restores formula-safe prefixes while reading a correction report for re-import", async () => {
    const original = '=HYPERLINK("https://example.test")';
    const [invalid] = validateCustomerImportRows([{
      rowNumber: 8, companyName: original, city: "Pune", pocName: "Asha Mehta", pocPhone: "bad", pocEmail: "asha@example.com",
    }]);
    const report = buildCustomerImportErrorCsv([invalid]);
    const parsed = await parseCustomerImportFile({ buffer: Buffer.from(report), originalname: "corrections.csv" });
    expect(parsed.rawRows[0].rowNumber).toBe(8);
    const mapped = mapCustomerRawRows(parsed, parsed.suggestedMapping);
    expect(mapped[0].companyName).toBe(original);
  });
});
