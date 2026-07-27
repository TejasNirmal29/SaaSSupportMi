// src/modules/customer/export.service.mts
import ExcelJS from "exceljs";
import type { ICustomer } from "./interface.mts";
import {
  BRAND,
  XL,
  createPdfDoc,
  collectPdfBuffer,
  drawPdfPageHeader,
  drawPdfTableHeader,
  drawPdfDataRow,
  stampPdfFooters,
  buildCsv,
  fmtDate,
  PDF_MARGIN,
} from "@/utils/exportTheme.mts";

// ── Column definitions ────────────────────────────────────────────────────────
const XL_COLS = [
  { header: "Customer ID", key: "customerId", width: 14 },
  { header: "Company Name", key: "companyName", width: 26 },
  { header: "POC Name", key: "pocName", width: 18 },
  { header: "POC Phone", key: "pocPhone", width: 16 },
  { header: "POC Email", key: "pocEmail", width: 28 },
  { header: "City", key: "city", width: 14 },
  { header: "Address", key: "address", width: 30 },
  { header: "Google Maps", key: "gmapLink", width: 22 },
  { header: "Total Tickets", key: "totalTickets", width: 14 },
  { header: "Is Active", key: "isActive", width: 12 },
  { header: "Created At", key: "createdAt", width: 22 },
  { header: "Updated At", key: "updatedAt", width: 22 },
] as const;

type Row = { [K in (typeof XL_COLS)[number]["key"]]: string | number };

const PDF_COLS = [
  { label: "ID", key: "customerId", width: 70, align: "left" },
  { label: "Company", key: "companyName", width: 150, align: "left" },
  { label: "POC", key: "pocName", width: 110, align: "left" },
  { label: "Phone", key: "pocPhone", width: 100, align: "left" },
  { label: "City", key: "city", width: 90, align: "left" },
  { label: "Tickets", key: "totalTickets", width: 60, align: "center" },
  { label: "Active", key: "isActive", width: 55, align: "center" },
] as const;

const CSV_HEADERS = XL_COLS.map((c) => c.header);

function toCsvRow(row: Row): Record<string, unknown> {
  return {
    "Customer ID": row.customerId,
    "Company Name": row.companyName,
    "POC Name": row.pocName,
    "POC Phone": row.pocPhone,
    "POC Email": row.pocEmail,
    City: row.city,
    Address: row.address,
    "Google Maps": row.gmapLink,
    "Total Tickets": row.totalTickets,
    "Is Active": row.isActive,
    "Created At": row.createdAt,
    "Updated At": row.updatedAt,
  };
}

// ── Flatten ───────────────────────────────────────────────────────────────────
function flatten(c: ICustomer): Row {
  return {
    customerId: c.customerId,
    companyName: c.companyName,
    pocName: c.pocName,
    pocPhone: c.pocPhone,
    pocEmail: c.pocEmail,
    city: c.city,
    address: c.address ?? "—",
    gmapLink: c.gmapLink ?? "—",
    totalTickets: c.totalTickets,
    isActive: c.isActive ? "Yes" : "No",
    createdAt: fmtDate(c.createdAt),
    updatedAt: fmtDate(c.updatedAt),
  };
}

// ── Excel ─────────────────────────────────────────────────────────────────────
export async function exportCustomersToExcel(
  customers: ICustomer[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Field Service Management System";
  wb.created = new Date();

  // ── Sheet 1: Data ──────────────────────────────────────────────────────────
  const ws = wb.addWorksheet("Customers", {
    views: [{ state: "frozen", ySplit: 2 }],
    properties: { tabColor: { argb: BRAND.primary } },
  });

  // Title row
  ws.mergeCells(1, 1, 1, XL_COLS.length);
  const titleCell = ws.getCell("A1");
  titleCell.value = `Customer Directory  ·  ${customers.length} records  ·  Generated ${new Date().toLocaleDateString("en-IN")}`;
  titleCell.font = {
    bold: true,
    size: 11,
    color: { argb: BRAND.headerFg },
    name: "Calibri",
  };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: BRAND.primary },
  };
  titleCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  ws.getRow(1).height = 24;

  // Column header row
  // Define columns (do not set `header` here — we write headers into row 2
  // explicitly to avoid ExcelJS writing into row 1 which is our merged title)
  ws.columns = XL_COLS.map((c) => ({ key: c.key, width: c.width }));
  const hRow = ws.getRow(2);
  hRow.values = XL_COLS.map((c) => c.header);
  hRow.eachCell((cell) => XL.applyHeader(cell));
  hRow.height = 22;

  // Data rows
  const rows = customers.length
    ? customers.map(flatten)
    : [Object.fromEntries(XL_COLS.map((c) => [c.key, ""])) as Row];
  rows.forEach((row, i) => {
    const r = ws.addRow(XL_COLS.map((c) => row[c.key]));
    r.eachCell((cell, col) => {
      XL.applyDataCell(cell, i % 2 === 1);
      // Highlight active / inactive
      if (XL_COLS[col - 1]?.key === "isActive") {
        cell.font = {
          ...cell.font,
          bold: true,
          color: { argb: row.isActive === "Yes" ? BRAND.done : BRAND.danger },
        };
      }
      if (XL_COLS[col - 1]?.key === "totalTickets") {
        cell.alignment = { ...cell.alignment, horizontal: "center" };
      }
    });
    r.height = 18;
  });

  ws.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: XL_COLS.length },
  };

  return wb.xlsx.writeBuffer().then((ab) => Buffer.from(ab));
}

// ── CSV ───────────────────────────────────────────────────────────────────────
export function exportCustomersToCsv(customers: ICustomer[]): string {
  return buildCsv(
    CSV_HEADERS,
    customers.map((customer) => toCsvRow(flatten(customer))),
  );
}

// ── PDF ───────────────────────────────────────────────────────────────────────
export async function exportCustomersToPdf(
  customers: ICustomer[],
): Promise<Buffer> {
  const doc = createPdfDoc(true); // landscape
  const bufferPromise = collectPdfBuffer(doc);

  const pageW = doc.page.width;
  const contentW = pageW - PDF_MARGIN * 2;
  const scale = contentW / PDF_COLS.reduce((s, c) => s + c.width, 0);
  const cols = PDF_COLS.map((c) => ({
    ...c,
    width: Math.round(c.width * scale),
  }));

  let y = 0;

  function newPage(first = false) {
    if (!first) doc.addPage();
    drawPdfPageHeader(
      doc,
      "Customer Directory",
      `${customers.length} customers`,
    );
    y = 72;
    y = drawPdfTableHeader(doc, cols, PDF_MARGIN, y);
  }

  newPage(true);

  customers.forEach((customer, idx) => {
    if (y + 15 > doc.page.height - 30) {
      doc.addPage();
      newPage();
    }
    const row = flatten(customer);
    y = drawPdfDataRow(
      doc,
      cols,
      Object.fromEntries(
        cols.map((c) => [c.key, String(row[c.key as keyof Row] ?? "—")]),
      ),
      PDF_MARGIN,
      y,
      15,
      idx % 2 === 1,
    );
  });

  if (!customers.length) {
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(BRAND.pdf.muted)
      .text("No customers found.", PDF_MARGIN, y + 20, {
        align: "center",
        width: contentW,
      });
  }

  stampPdfFooters(doc, "Customer Directory");
  doc.flushPages();
  doc.end();
  return bufferPromise;
}
