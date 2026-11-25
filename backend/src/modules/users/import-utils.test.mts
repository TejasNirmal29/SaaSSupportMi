import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildEmployeeTemplate, buildCsvTemplate, parseEmployeeFile, normalizeIndianMobile, dateValue, MAX_IMPORT_ROWS } from "./import-utils.mts";

describe("employee import templates and normalization",()=>{
 it("downloads a ready-to-import workbook with blank employee sheet and separate examples",async()=>{
  const bytes=await buildEmployeeTemplate();
  const parsed=await parseEmployeeFile({buffer:bytes,originalname:"supportmi-users-template.xlsx"});
  expect(parsed.headers).toEqual(["Full Name","Mobile Number","Email Address","City","Address","Joining Date","Date of Birth"]);
  expect(parsed.rows).toHaveLength(0);
  const book=new ExcelJS.Workbook();await book.xlsx.load(bytes as never);
  expect(book.worksheets.map(x=>x.name)).toEqual(["Employees","Instructions","Example Data - Not Imported"]);
  expect(book.worksheets[2].rowCount).toBeGreaterThan(1);
  expect(book.worksheets[0].getColumn(2).numFmt).toBe("@");
  expect(book.worksheets[0].getColumn(6).numFmt).toContain("dd/mm/yyyy");
 });
 it("parses generated CSV headers and the prior technical field names",async()=>{
  const blank=await parseEmployeeFile({buffer:Buffer.from("\uFEFF"+buildCsvTemplate()),originalname:"template.csv"});
  expect(blank.rows).toHaveLength(0);
  const file="fullName,phone,email,city,address,joinDate,dob,password\r\nAsha Mehta,+91 98765-43210, ASHA@Example.com ,,,15/04/2024,03/08/1995,secret";
  const parsed=await parseEmployeeFile({buffer:Buffer.from(file),originalname:"legacy.csv"});
  expect(parsed.rows[0].values.fullName).toBe("Asha Mehta");
  expect(parsed.warnings.join(" ")).toMatch(/Password columns are ignored/);
 });
 it("flags headers that ambiguously point to the same employee field",async()=>{
  const parsed=await parseEmployeeFile({buffer:Buffer.from("Full Name,Mobile Number,Email Address,Official Email\nAsha,9876543210,asha@example.com,asha@example.com"),originalname:"ambiguous.csv"});
  expect(parsed.headers[3]).toMatch(/column 4/i);
  expect(parsed.warnings.join(" ")).toMatch(/Ambiguous or duplicate/);
 });
 it.each(["9876543210","+91 9876543210","+919876543210","98765 43210","98765-43210"])("normalizes Indian phone %s",value=>expect(normalizeIndianMobile(value)).toBe("9876543210"));
 it.each(["1234567890","987654321","+1 9876543210"])("rejects invalid phone %s",value=>expect(normalizeIndianMobile(value)).toBeUndefined());
 it.each([["2024-04-15","2024-04-15"],["15/04/2024","2024-04-15"],["15-04-2024","2024-04-15"]] as const)("normalizes date %s",(input,expected)=>expect(dateValue(input)).toBe(expected));
 it("accepts Excel serial values only when parsed from an Excel cell",()=>{expect(dateValue(45662,false,true)).toBe("2025-01-05");expect(dateValue("45662")).toBeUndefined();});
 it.each(["31/02/2024","04/05/24","13/13/2024"])("rejects invalid or ambiguous date %s",value=>expect(dateValue(value)).toBeUndefined());
 it("ignores blank rows and accepts a BOM and reordered columns",async()=>{
  const csv="\uFEFFOfficial Email,DOJ,Contact Number,Employee Name\r\n,,,\r\na@example.com,12/01/2025,9876543210,Asha";
  const result=await parseEmployeeFile({buffer:Buffer.from(csv),originalname:"people.csv"});
  expect(result.rows).toHaveLength(1);expect(result.rows[0].rowNumber).toBe(3);
 });
 it("does not silently drop values beyond the available CSV headings",async()=>{
  const result=await parseEmployeeFile({buffer:Buffer.from("Full Name,Mobile Number,Email Address\nAsha,9876543210,asha@example.com,unexpected value"),originalname:"extra.csv"});
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0].issues?.[0]).toMatch(/extra values/i);
 });
 it("reads native Excel date cells, Excel serial dates, and flags formulas",async()=>{
  const workbook=new ExcelJS.Workbook();const sheet=workbook.addWorksheet("Employees");
  sheet.addRow(["Full Name","Mobile Number","Email Address","City","Joining Date","Date of Birth"]);
  sheet.addRow(["Asha",9876543210,"asha@example.com","Pune",new Date("2024-04-15T00:00:00.000Z"),45662]);
  sheet.getCell("D2").value={formula:'HYPERLINK("https://example.com")'};
  const buffer=Buffer.from(await workbook.xlsx.writeBuffer());
  const result=await parseEmployeeFile({buffer,originalname:"dates.xlsx"});
  expect(result.rows[0].values["Joining Date"]).toBe("2024-04-15");
  expect(result.rows[0].values["Date of Birth"]).toBe("2025-01-05");
  expect(String(result.rows[0].values.City)).toContain("Formula cells are not accepted");
 });
 it("enforces the documented row limit",async()=>{
  const rows=Array.from({length:MAX_IMPORT_ROWS+1},(_,i)=>`A${i},9876543210,a${i}@example.com`).join("\n");
  await expect(parseEmployeeFile({buffer:Buffer.from(`Full Name,Mobile Number,Email Address\n${rows}`),originalname:"large.csv"})).rejects.toThrow(/limited to 100/);
 });
 it("rejects malformed workbook archives before Excel parsing",async()=>{
  await expect(parseEmployeeFile({buffer:Buffer.alloc(64),originalname:"broken.xlsx"})).rejects.toThrow(/not a valid workbook/i);
 });
});
