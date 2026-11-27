import ExcelJS from "exceljs";
import { AppError } from "@/middlewares/error.middleware.mts";

export const MAX_IMPORT_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 100;
export const IMPORT_HEADERS = ["Full Name", "Mobile Number", "Email Address", "City", "Address", "Joining Date", "Date of Birth"];
const aliases: Record<string, string> = {
  fullname: "fullName", name: "fullName", employeename: "fullName", employee: "fullName", empname: "fullName", staffname: "fullName",
  mobile: "phone", mobilenumber: "phone", mobileno: "phone", phone: "phone", phonenumber: "phone", contactnumber: "phone", contactno: "phone",
  email: "email", emailaddress: "email", emailid: "email", officialemail: "email", officialemailid: "email", workemail: "email",
  city: "city", address: "address", joiningdate: "joinDate", dateofjoining: "joinDate", joindate: "joinDate", doj: "joinDate",
  dateofbirth: "dob", dob: "dob", birthdate: "dob", password: "password",
};
export function canonicalHeader(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}
export function fieldForHeader(value: string): string | undefined { return aliases[canonicalHeader(value)]; }
function disambiguateHeaders(headers: string[], duplicates: string[]): string[] {
  const seenHeadings = new Set<string>(), seenFields = new Set<string>();
  return headers.map((header, index) => {
    const key = canonicalHeader(header), field = fieldForHeader(header);
    if (seenHeadings.has(key) || Boolean(field && seenFields.has(field))) {
      duplicates.push(header || "(blank)");
      return `${header || "Column"} (column ${index + 1})`;
    }
    seenHeadings.add(key);
    if (field) seenFields.add(field);
    return header;
  });
}
export function emptyImportRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every((v) => v == null || String(v).trim() === "");
}

export function normalizeIndianMobile(value: unknown): string | undefined {
  let phone = String(value ?? "").trim().replace(/^'/, "").replace(/[\s().-]/g, "");
  if (phone.startsWith("+91")) phone = phone.slice(3);
  else if (phone.startsWith("91") && phone.length === 12) phone = phone.slice(2);
  return /^[6-9]\d{9}$/.test(phone) ? phone : undefined;
}

function dateValue(value: unknown, excelDate1904 = false, allowExcelSerial = false): string | undefined {
  if (value == null || String(value).trim() === "") return undefined;
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2,"0")}-${String(value.getUTCDate()).padStart(2,"0")}`;
  }
  const raw = String(value).trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
  let y: number, m: number, d: number;
  if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; }
  else if (dmy) { d = +dmy[1]; m = +dmy[2]; y = +dmy[3]; }
  else if (allowExcelSerial && typeof value === "number" && Number.isFinite(value)) {
    const serial = Number(raw);
    if (serial < (excelDate1904 ? 0 : 1) || serial > 2958465) return undefined;
    if (!excelDate1904 && Math.floor(serial) === 60) return undefined; // Excel's fictitious 1900-02-29
    const epoch = excelDate1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,30);
    const date = new Date(epoch + Math.floor(serial) * 86400000);
    y = date.getUTCFullYear(); m = date.getUTCMonth() + 1; d = date.getUTCDate();
  } else return undefined;
  const check = new Date(Date.UTC(y,m-1,d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m-1 || check.getUTCDate() !== d) return undefined;
  return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}

function scalar(value: unknown, excelDate1904: boolean): unknown {
  if (value instanceof Date) return dateValue(value, excelDate1904) ?? "[Invalid date]";
  if (value && typeof value === "object") {
    const v = value as { text?: unknown; result?: unknown; formula?: unknown; richText?: {text:string}[] };
    if (Array.isArray(v.richText)) return v.richText.map((x) => x.text).join("");
    if ("formula" in v) return "[Formula cells are not accepted; paste the calculated value]";
    if (v.text != null) return v.text;
    if (v.result != null) return v.result;
  }
  return value;
}

export function assertSafeWorkbookArchive(buffer: Buffer): void {
  if (buffer.length < 22) throw new AppError("This Excel file is incomplete", 422);
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65_557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new AppError("This Excel file is not a valid workbook", 422);
  const entries = buffer.readUInt16LE(end + 10);
  const centralSize = buffer.readUInt32LE(end + 12);
  let offset = buffer.readUInt32LE(end + 16);
  if (entries > 1000 || offset + centralSize > end) throw new AppError("This Excel workbook has an invalid or oversized directory", 422);
  let expanded = 0;
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new AppError("This Excel workbook is malformed", 422);
    const compressed = buffer.readUInt32LE(offset + 20);
    const uncompressed = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28), extraLength = buffer.readUInt16LE(offset + 30), commentLength = buffer.readUInt16LE(offset + 32);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (uncompressed === 0xffffffff || compressed === 0xffffffff || name.startsWith("/") || name.split(/[\\/]/).includes("..")) throw new AppError("This Excel workbook uses unsupported archive entries", 422);
    if (uncompressed > 10 * 1024 * 1024 || (compressed === 0 && uncompressed > 0) || (compressed > 0 && uncompressed / compressed > 100)) throw new AppError("This Excel workbook expands beyond the safe import size", 413);
    expanded += uncompressed;
    if (expanded > 25 * 1024 * 1024) throw new AppError("This Excel workbook expands beyond the safe import size", 413);
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

export async function parseEmployeeFile(file: { buffer: Buffer; originalname: string }): Promise<{ headers: string[]; rows: { rowNumber: number; values: Record<string, unknown>; issues?: string[] }[]; warnings: string[] }> {
  if (file.buffer.length > MAX_IMPORT_FILE_BYTES) throw new AppError("File is larger than 3 MB", 413);
  const ext = file.originalname.toLowerCase().split(".").pop();
  let headers: string[] = [];
  const duplicateHeaders: string[] = [];
  let rows: { rowNumber: number; values: Record<string, unknown>; issues?: string[] }[] = [];
  if (ext === "csv") {
    let text: string;
    if (file.buffer[0] === 0xff && file.buffer[1] === 0xfe) text = file.buffer.subarray(2).toString("utf16le");
    else if (file.buffer[0] === 0xfe && file.buffer[1] === 0xff) {
      const swapped = Buffer.from(file.buffer.subarray(2));
      for (let i = 0; i + 1 < swapped.length; i += 2) { const b = swapped[i]; swapped[i] = swapped[i + 1]; swapped[i + 1] = b; }
      text = swapped.toString("utf16le");
    } else text = file.buffer.toString("utf8").replace(/^\uFEFF/, "");
    const matrix: string[][] = [];
    let row: string[] = [], cell = "", quoted = false;
    for (let i=0;i<text.length;i++) {
      const ch=text[i];
      if (ch==='"' && quoted && text[i+1]==='"') { cell+='"'; i++; }
      else if (ch==='"') quoted=!quoted;
      else if (ch==="," && !quoted) { row.push(cell); cell=""; }
      else if ((ch==="\n"||ch==="\r")&&!quoted) { row.push(cell); matrix.push(row); row=[]; cell=""; if(ch==="\r"&&text[i+1]==="\n")i++; }
      else cell+=ch;
    }
    if (quoted) throw new AppError("The CSV contains an unclosed quoted value", 422);
    if (cell.length || row.length) { row.push(cell); matrix.push(row); }
    headers=(matrix.shift()??[]).map((x)=>x.trim());
    headers=disambiguateHeaders(headers,duplicateHeaders);
    rows=matrix.map((cells,index)=>{const extraValues=cells.slice(headers.length).some(value=>value.trim()!=="");return {rowNumber:index+2,values:Object.fromEntries(headers.map((h,i)=>[h,(cells[i]??"").trim()])),...(extraValues?{issues:["This row has extra values. Check for an unquoted comma or an incorrect heading."]}:{})};}).filter((r)=>!emptyImportRow(r.values)||Boolean(r.issues?.length));
  } else if (ext === "xlsx") {
    assertSafeWorkbookArchive(file.buffer);
    const workbook=new ExcelJS.Workbook(); await workbook.xlsx.load(file.buffer as never);
    const sheet=workbook.worksheets[0];
    if(!sheet)throw new AppError("The Excel file has no worksheet",422);
    const head=sheet.getRow(1); headers=Array.from({length:head.cellCount},(_,i)=>String(scalar(head.getCell(i+1).value,false)??"").trim());
    headers=disambiguateHeaders(headers,duplicateHeaders);
    rows=[];
    for(let n=2;n<=sheet.rowCount;n++){
      const r=sheet.getRow(n), values:Record<string,unknown>={};
      headers.forEach((h,i)=>{
        const cellValue=scalar(r.getCell(i+1).value,Boolean(workbook.properties.date1904));
        const field=fieldForHeader(h);
        values[h]=(typeof cellValue==="number"&&(field==="joinDate"||field==="dob"))
          ? dateValue(cellValue,Boolean(workbook.properties.date1904),true)??"[Invalid date]"
          : cellValue;
      });
      const extraValues=Array.from({length:Math.max(0,r.cellCount-headers.length)},(_,i)=>scalar(r.getCell(headers.length+i+1).value,Boolean(workbook.properties.date1904))).some(value=>value!=null&&String(value).trim()!=="");
      if(!emptyImportRow(values)||extraValues)rows.push({rowNumber:n,values,...(extraValues?{issues:["This row has extra values. Check for an incorrect heading."]}:{})});
      if(rows.length>MAX_IMPORT_ROWS)throw new AppError(`Import is limited to ${MAX_IMPORT_ROWS} employees per file`,422);
    }
  } else throw new AppError("Upload a CSV or Excel (.xlsx) file",415);
  if(!headers.length)throw new AppError("The file is missing a header row",422);
  if(rows.length>MAX_IMPORT_ROWS)throw new AppError(`Import is limited to ${MAX_IMPORT_ROWS} employees per file`,422);
  const warnings:string[]=[];
  duplicateHeaders.forEach(h=>warnings.push(`Ambiguous or duplicate column heading: ${h}; choose the correct column mapping before continuing.`));
  headers.forEach((h)=>{if(fieldForHeader(h)==="password")warnings.push("Password columns are ignored. Employees receive a secure invitation to set their own password.");});
  return {headers,rows,warnings:[...new Set(warnings)]};
}

export async function buildEmployeeTemplate(): Promise<Buffer> {
  const wb=new ExcelJS.Workbook();
  const employees=wb.addWorksheet("Employees"); employees.addRow(IMPORT_HEADERS);
  employees.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}}; employees.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF701A40"}};
  employees.columns=[{width:28},{width:20,style:{numFmt:"@"}},{width:32},{width:20},{width:36},{width:18,style:{numFmt:"dd/mm/yyyy"}},{width:18,style:{numFmt:"dd/mm/yyyy"}}]; employees.views=[{state:"frozen",ySplit:1}];
  const instructions=wb.addWorksheet("Instructions");
  [["SupportMI employee import"],["Fill in the Employees sheet; leave optional fields blank when unknown."],["Required: Full Name, Mobile Number, Email Address."],["Mobile numbers: Indian 10 digit number, optionally with +91."],["Dates: YYYY-MM-DD or DD/MM/YYYY (Indian day/month/year)."],["Maximum 100 employees per file. Do not include passwords."],["An invitation email lets each employee set a private password."]].forEach(x=>instructions.addRow(x));
  instructions.getColumn(1).width=100; instructions.getRow(1).font={bold:true,size:16,color:{argb:"FF701A40"}};
  const examples=wb.addWorksheet("Example Data - Not Imported"); examples.addRow(IMPORT_HEADERS); examples.addRow(["Asha Mehta","9876543210","asha.example@example.com","Pune","Example address","15/04/2024","03/08/1995"]); examples.addRow(["Rohan Shah","+91 98765-43210","rohan.example@example.com","Mumbai","","2025-01-12",""]); examples.columns=employees.columns; examples.getRow(1).font={bold:true};
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export function buildCsvTemplate(): string { return `${IMPORT_HEADERS.join(",")}\r\n`; }
export function buildExampleCsv(): string { return `${IMPORT_HEADERS.join(",")}\r\nAsha Mehta,9876543210,asha.example@example.com,Pune,Example address,15/04/2024,03/08/1995\r\n`; }
export { dateValue };
