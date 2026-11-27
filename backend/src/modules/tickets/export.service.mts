import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { ITicket } from "./interface.mts";

interface TicketExportRow {
  "Ticket No.": string;
  Channel: string;
  Status: string;
  Priority: string;
  Source: string;
  "Customer Name": string;
  "Customer Phone": string;
  "Customer Email": string;
  "Secondary Phone": string;
  Category: string;
  Department: string;
  Subject: string;
  Description: string;
  "Service Location": string;
  Resolution: string;
  "Proof Photos": number;
  "Requested By": string;
  "Assigned To": string;
  "Additional Assignees": string;
  "Created By": string;
  "Due At": string;
  "Created At": string;
  "Updated At": string;
  "Closed At": string;
}

const HEADER_BG = "1E3A5F";
const HEADER_FG = "FFFFFF";
const ROW_ALT_BG = "EBF2FA";
const BORDER_COLOR = "B0C4DE";
const ACCENT_COLOR = "2563EB";

const COLUMNS: { header: string; key: keyof TicketExportRow; width: number }[] =
  [
    { header: "Ticket No.", key: "Ticket No.", width: 14 },
    { header: "Channel", key: "Channel", width: 11 },
    { header: "Status", key: "Status", width: 14 },
    { header: "Priority", key: "Priority", width: 11 },
    { header: "Source", key: "Source", width: 13 },
    { header: "Customer Name", key: "Customer Name", width: 22 },
    { header: "Customer Phone", key: "Customer Phone", width: 16 },
    { header: "Customer Email", key: "Customer Email", width: 26 },
    { header: "Secondary Phone", key: "Secondary Phone", width: 16 },
    { header: "Category", key: "Category", width: 18 },
    { header: "Department", key: "Department", width: 18 },
    { header: "Subject", key: "Subject", width: 28 },
    { header: "Description", key: "Description", width: 30 },
    { header: "Service Location", key: "Service Location", width: 20 },
    { header: "Resolution", key: "Resolution", width: 28 },
    { header: "Proof Photos", key: "Proof Photos", width: 13 },
    { header: "Requested By", key: "Requested By", width: 18 },
    { header: "Assigned To", key: "Assigned To", width: 20 },
    {
      header: "Additional Assignees",
      key: "Additional Assignees",
      width: 24,
    },
    { header: "Created By", key: "Created By", width: 18 },
    { header: "Due At", key: "Due At", width: 20 },
    { header: "Created At", key: "Created At", width: 20 },
    { header: "Updated At", key: "Updated At", width: 20 },
    { header: "Closed At", key: "Closed At", width: 20 },
  ];

const PDF_COLUMNS = [
  { label: "Ticket No.", key: "ticketNo", width: 70 },
  { label: "Status", key: "status", width: 65 },
  { label: "Priority", key: "priority", width: 55 },
  { label: "Customer", key: "customer.companyName", width: 110 },
  { label: "Category", key: "category.name", width: 90 },
  { label: "Subject", key: "subject", width: 140 },
  { label: "Assignee", key: "technician.fullName", width: 90 },
  { label: "Created At", key: "createdAt", width: 80 },
];

class TicketExportService {
  private formatDate(date: Date | string | null | undefined): string {
    if (!date) return "—";
    return new Date(date).toLocaleString("en-IN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  private str(value: unknown): string {
    if (value === null || value === undefined) return "—";
    return String(value).trim() || "—";
  }

  private escapeCsv(value: unknown): string {
    if (value === null || value === undefined) return "";
    const s = String(value);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  private resolve(obj: any, path: string): string {
    const val = path.split(".").reduce((o, k) => o?.[k], obj);
    if (path === "createdAt") return this.formatDate(val);
    return this.str(val);
  }

  private flattenRow(ticket: ITicket): TicketExportRow {
    const additionalAssignees = ticket.ticketAssignments
      .map((a) => a.technician.fullName)
      .join("; ");

    return {
      "Ticket No.": ticket.ticketNo,
      Channel: ticket.channel,
      Status: ticket.status,
      Priority: ticket.priority,
      Source: ticket.source,
      "Customer Name": this.str(ticket.customer?.companyName),
      "Customer Phone": this.str(ticket.customer?.pocPhone),
      "Customer Email": this.str(ticket.customer?.pocEmail),
      "Secondary Phone": this.str(ticket.secondaryPhone),
      Category: this.str(ticket.category?.name),
      Department: this.str(ticket.department?.name),
      Subject: ticket.subject,
      Description: this.str(ticket.description),
      "Service Location": this.str(ticket.serviceLocation),
      Resolution: this.str(ticket.resolution),
      "Proof Photos": ticket.proofPhotoUrls?.length ?? 0,
      "Requested By": this.str(ticket.requestedByUser?.name),
      "Assigned To": this.str(ticket.technician?.fullName),
      "Additional Assignees": additionalAssignees || "None",
      "Created By": this.str(ticket.createdByUser?.name),
      "Due At": this.formatDate(ticket.dueAt),
      "Created At": this.formatDate(ticket.createdAt),
      "Updated At": this.formatDate(ticket.updatedAt),
      "Closed At": this.formatDate(ticket.closedAt),
    };
  }

  // ── Excel ──────────────────────────────────────────────────────────────────

  async exportToExcel(tickets: ITicket[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Ticket Management System";
    wb.created = new Date();

    const ws = wb.addWorksheet("Tickets", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    ws.columns = COLUMNS.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width,
    }));

    const headerRow = ws.getRow(1);
    headerRow.eachCell((cell) => {
      cell.font = {
        bold: true,
        color: { argb: HEADER_FG },
        size: 10,
        name: "Calibri",
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: HEADER_BG },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: false,
      };
      cell.border = {
        bottom: { style: "medium", color: { argb: BORDER_COLOR } },
        right: { style: "thin", color: { argb: BORDER_COLOR } },
      };
    });
    headerRow.height = 22;

    const rows =
      tickets.length > 0
        ? tickets.map((t) => this.flattenRow(t))
        : [
            Object.fromEntries(
              COLUMNS.map((c) => [c.key, ""]),
            ) as unknown as TicketExportRow,
          ];

    rows.forEach((row, i) => {
      const dataRow = ws.addRow(row);
      const isAlt = i % 2 === 1;

      dataRow.eachCell((cell) => {
        cell.font = { size: 9, name: "Calibri" };
        cell.alignment = { vertical: "middle", wrapText: false };
        if (isAlt) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: ROW_ALT_BG },
          };
        }
        cell.border = {
          bottom: { style: "hair", color: { argb: BORDER_COLOR } },
          right: { style: "hair", color: { argb: BORDER_COLOR } },
        };
      });
      dataRow.height = 18;
    });

    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: COLUMNS.length },
    };

    // ── Summary sheet ────────────────────────────────────────────────────────
    const summary = wb.addWorksheet("Summary");
    summary.columns = [
      { header: "Metric", key: "metric", width: 28 },
      { header: "Value", key: "value", width: 20 },
    ];

    summary.getRow(1).eachCell((cell) => {
      cell.font = {
        bold: true,
        color: { argb: HEADER_FG },
        size: 10,
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: HEADER_BG },
      };
      cell.alignment = { horizontal: "center" };
    });
    summary.getRow(1).height = 22;

    const statusCounts = tickets.reduce<Record<string, number>>((acc, t) => {
      acc[t.status] = (acc[t.status] ?? 0) + 1;
      return acc;
    }, {});

    const priorityCounts = tickets.reduce<Record<string, number>>((acc, t) => {
      acc[t.priority] = (acc[t.priority] ?? 0) + 1;
      return acc;
    }, {});

    const summaryData: { metric: string; value: string | number }[] = [
      { metric: "Total Tickets", value: tickets.length },
      { metric: "Export Generated", value: new Date().toLocaleString("en-IN") },
      { metric: "", value: "" },
      { metric: "── By Status ──", value: "" },
      ...Object.entries(statusCounts).map(([k, v]) => ({
        metric: `  ${k}`,
        value: v,
      })),
      { metric: "", value: "" },
      { metric: "── By Priority ──", value: "" },
      ...Object.entries(priorityCounts).map(([k, v]) => ({
        metric: `  ${k}`,
        value: v,
      })),
    ];

    summaryData.forEach((row, i) => {
      const r = summary.addRow(row);
      r.getCell(1).font = { bold: row.metric.startsWith("──"), size: 9 };
      r.getCell(2).font = { size: 9 };
      if (i % 2 === 0) {
        r.eachCell((cell) => {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: ROW_ALT_BG },
          };
        });
      }
      r.height = 17;
    });

    return wb.xlsx.writeBuffer().then((ab) => Buffer.from(ab));
  }

  // ── CSV ────────────────────────────────────────────────────────────────────

  exportToCsv(tickets: ITicket[]): string {
    const headers = COLUMNS.map((c) => this.escapeCsv(c.header)).join(",");

    if (tickets.length === 0) return "\uFEFF" + headers;

    const lines = tickets.map((ticket) => {
      const row = this.flattenRow(ticket);
      return COLUMNS.map((c) => this.escapeCsv(row[c.key])).join(",");
    });

    return "\uFEFF" + [headers, ...lines].join("\n");
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  exportToPdf(tickets: ITicket[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        margin: 30,
        size: "A4",
        layout: "landscape",
        bufferPages: true, // ← required for switchToPage to work
        info: {
          Title: "Tickets Report",
          Author: "Ticket Management System",
          Subject: "Exported Tickets",
        },
      });

      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const marginL = 30;
      const pageW = doc.page.width - marginL * 2;

      const totalColW = PDF_COLUMNS.reduce((s, c) => s + c.width, 0);
      const scale = pageW / totalColW;
      const cols = PDF_COLUMNS.map((c) => ({ ...c, width: c.width * scale }));

      const ROW_H = 16;
      const HEADER_H = 20;

      // ── Header bar ────────────────────────────────────────────────────────
      doc.rect(0, 0, doc.page.width, 50).fill(`#${HEADER_BG}`);
      doc
        .fillColor(`#${HEADER_FG}`)
        .fontSize(16)
        .font("Helvetica-Bold")
        .text("Tickets Report", marginL, 12, { width: pageW, align: "center" });
      doc
        .fillColor(`#${HEADER_FG}`)
        .fontSize(8)
        .font("Helvetica")
        .text(
          `Generated: ${new Date().toLocaleString("en-IN")}   |   Total Records: ${tickets.length}`,
          marginL,
          32,
          { width: pageW, align: "center" },
        );

      let y = 60;

      const drawTableHeader = () => {
        doc.rect(marginL, y, pageW, HEADER_H).fill(`#${ACCENT_COLOR}`);
        let x = marginL;
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("white");
        for (const col of cols) {
          doc.text(col.label, x + 4, y + 6, {
            width: col.width - 8,
            ellipsis: true,
            lineBreak: false,
          });
          x += col.width;
        }
        y += HEADER_H;
      };

      drawTableHeader();

      if (tickets.length === 0) {
        doc
          .font("Helvetica")
          .fontSize(10)
          .fillColor("#888888")
          .text(
            "No tickets found for the selected date range.",
            marginL,
            y + 20,
            {
              align: "center",
              width: pageW,
            },
          );
      } else {
        tickets.forEach((ticket, idx) => {
          if (y + ROW_H > doc.page.height - 40) {
            doc.addPage();
            // Repeat header bar on new page
            doc.rect(0, 0, doc.page.width, 50).fill(`#${HEADER_BG}`);
            doc
              .fillColor(`#${HEADER_FG}`)
              .fontSize(16)
              .font("Helvetica-Bold")
              .text("Tickets Report", marginL, 12, {
                width: pageW,
                align: "center",
              });
            doc
              .fillColor(`#${HEADER_FG}`)
              .fontSize(8)
              .font("Helvetica")
              .text(
                `Generated: ${new Date().toLocaleString("en-IN")}   |   Total Records: ${tickets.length}`,
                marginL,
                32,
                { width: pageW, align: "center" },
              );
            y = 60;
            drawTableHeader();
          }

          if (idx % 2 === 0) {
            doc.rect(marginL, y, pageW, ROW_H).fill(`#${ROW_ALT_BG}`);
          } else {
            doc.rect(marginL, y, pageW, ROW_H).fill("white");
          }
          doc.rect(marginL, y, pageW, ROW_H).stroke(`#${BORDER_COLOR}`);

          let x = marginL;
          doc.font("Helvetica").fontSize(7).fillColor("#1a1a1a");
          for (const col of cols) {
            const value = this.resolve(ticket, col.key);
            doc.text(value, x + 4, y + 5, {
              width: col.width - 8,
              ellipsis: true,
              lineBreak: false,
            });
            x += col.width;
          }
          y += ROW_H;
        });
      }

      // ── Footer on all pages using bufferPages ────────────────────────────
      const totalPages = doc.bufferedPageRange().count;
      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(i);
        doc
          .fontSize(7)
          .fillColor("#888888")
          .font("Helvetica")
          .text(
            `Page ${i + 1} of ${totalPages}  |  Ticket Management System`,
            marginL,
            doc.page.height - 18,
            { align: "center", width: pageW },
          );
      }

      doc.flushPages(); // ← flush buffered pages before end
      doc.end();
    });
  }
}

const ticketExportService = new TicketExportService();
export default ticketExportService;
