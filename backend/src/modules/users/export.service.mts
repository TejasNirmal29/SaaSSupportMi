import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { IOrgUser } from "./interface.mts";

// ── Theme constants ────────────────────────────────────────────────────────────
const HEADER_BG = "1E3A5F";
const HEADER_FG = "FFFFFF";
const ROW_ALT_BG = "EBF2FA";
const BORDER_COLOR = "B0C4DE";
const ACCENT_COLOR = "2563EB";

// ── Row shape ──────────────────────────────────────────────────────────────────
interface UserExportRow {
  "Employee ID": string;
  "Full Name": string;
  "Date of Birth": string;
  Phone: string;
  Email: string;
  City: string;
  "PAN Number": string;
  Address: string;
  "Join Date": string;
  "Is Active": string;
  "Created At": string;
  "Updated At": string;
}

// ── Typed column definitions ───────────────────────────────────────────────────
const COLUMNS: {
  header: string;
  key: keyof UserExportRow;
  width: number;
}[] = [
  { header: "Employee ID", key: "Employee ID", width: 14 },
  { header: "Full Name", key: "Full Name", width: 24 },
  { header: "Date of Birth", key: "Date of Birth", width: 16 },
  { header: "Phone", key: "Phone", width: 16 },
  { header: "Email", key: "Email", width: 28 },
  { header: "City", key: "City", width: 16 },
  { header: "PAN Number", key: "PAN Number", width: 16 },
  { header: "Address", key: "Address", width: 32 },
  { header: "Join Date", key: "Join Date", width: 14 },
  { header: "Is Active", key: "Is Active", width: 11 },
  { header: "Created At", key: "Created At", width: 22 },
  { header: "Updated At", key: "Updated At", width: 22 },
];

// ── PDF column definitions (landscape) ────────────────────────────────────────
const PDF_COLUMNS: {
  label: string;
  key: keyof IOrgUser | string;
  width: number;
}[] = [
  { label: "Employee ID", key: "employeeId", width: 70 },
  { label: "Full Name", key: "fullName", width: 120 },
  { label: "Phone", key: "phone", width: 90 },
  { label: "Email", key: "email", width: 150 },
  { label: "City", key: "city", width: 80 },
  { label: "Join Date", key: "joinDate", width: 80 },
  { label: "Status", key: "isActive", width: 60 },
];

// ── Service ────────────────────────────────────────────────────────────────────
class UserExportService {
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

  private formatDateOnly(date: Date | string | null | undefined): string {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("en-IN");
  }

  /** Returns "—" for null / undefined / empty, otherwise the string value. */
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

  /** Resolve a path on a user object for PDF rendering. */
  private resolve(user: IOrgUser, key: string): string {
    if (key === "isActive") return user.isActive ? "Active" : "Inactive";
    if (key === "joinDate") return this.formatDateOnly(user.joinDate);
    const val = (user as any)[key];
    return this.str(val);
  }

  private flattenRow(user: IOrgUser): UserExportRow {
    return {
      "Employee ID": user.employeeId,
      "Full Name": user.fullName,
      "Date of Birth": this.formatDateOnly(user.dob),
      Phone: user.phone,
      Email: user.email,
      City: user.city ?? "",
      "PAN Number": "",
      Address: this.str(user.address),
      "Join Date": this.formatDateOnly(user.joinDate),
      "Is Active": user.isActive ? "Yes" : "No",
      "Created At": this.formatDate(user.createdAt),
      "Updated At": this.formatDate(user.updatedAt),
    };
  }

  async exportToExcel(users: IOrgUser[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "User Export";
    wb.created = new Date();

    const ws = wb.addWorksheet("Users", {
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
      users.length > 0
        ? users.map((t) => this.flattenRow(t))
        : [
            Object.fromEntries(
              COLUMNS.map((c) => [c.key, ""]),
            ) as unknown as UserExportRow,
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

    const summary = wb.addWorksheet("Summary");
    summary.columns = [
      { header: "Metric", key: "metric", width: 30 },
      { header: "Value", key: "value", width: 22 },
    ];

    const summaryHeader = summary.getRow(1);
    summaryHeader.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: HEADER_FG }, size: 10 };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: HEADER_BG },
      };
      cell.alignment = { horizontal: "center" };
    });
    summaryHeader.height = 22;

    const activeCounts = users.reduce<Record<string, number>>((acc, t) => {
      const key = t.isActive ? "Active" : "Inactive";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});

    const cityCounts = users.reduce<Record<string, number>>((acc, t) => {
      const city = t.city ?? "Unknown";
      acc[city] = (acc[city] ?? 0) + 1;
      return acc;
    }, {});

    const summaryData: { metric: string; value: string | number }[] = [
      { metric: "Total Users", value: users.length },
      { metric: "Export Generated", value: new Date().toLocaleString("en-IN") },
      { metric: "", value: "" },
      { metric: "── By Status ──", value: "" },
      ...Object.entries(activeCounts).map(([k, v]) => ({
        metric: `  ${k}`,
        value: v,
      })),
      { metric: "", value: "" },
      { metric: "── By City ──", value: "" },
      ...Object.entries(cityCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([k, v]) => ({ metric: `  ${k}`, value: v })),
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

  exportToCsv(users: IOrgUser[]): string {
    const headers = COLUMNS.map((c) => this.escapeCsv(c.header)).join(",");

    if (users.length === 0) return "\uFEFF" + headers;

    const lines = users.map((user) => {
      const row = this.flattenRow(user);
      return COLUMNS.map((c) => this.escapeCsv(row[c.key])).join(",");
    });

    return "\uFEFF" + [headers, ...lines].join("\n");
  }

  exportToPdf(users: IOrgUser[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        margin: 30,
        size: "A4",
        layout: "landscape",
        bufferPages: true,
        info: {
          Title: "Users Report",
          Author: "User Management System",
          Subject: "Exported Users",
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

      const drawBanner = () => {
        doc.rect(0, 0, doc.page.width, 50).fill(`#${HEADER_BG}`);
        doc
          .fillColor(`#${HEADER_FG}`)
          .fontSize(16)
          .font("Helvetica-Bold")
          .text("Users Report", marginL, 12, {
            width: pageW,
            align: "center",
          });
        doc
          .fillColor(`#${HEADER_FG}`)
          .fontSize(8)
          .font("Helvetica")
          .text(
            `Generated: ${new Date().toLocaleString("en-IN")}   |   Total Records: ${users.length}`,
            marginL,
            32,
            { width: pageW, align: "center" },
          );
      };

      const drawTableHeader = (y: number): number => {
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
        return y + HEADER_H;
      };

      drawBanner();
      let y = drawTableHeader(60);

      if (users.length === 0) {
        doc
          .font("Helvetica")
          .fontSize(10)
          .fillColor("#888888")
          .text("No users found.", marginL, y + 20, {
            align: "center",
            width: pageW,
          });
      } else {
        users.forEach((user, idx) => {
          if (y + ROW_H > doc.page.height - 40) {
            doc.addPage();
            drawBanner();
            y = drawTableHeader(60);
          }

          doc
            .rect(marginL, y, pageW, ROW_H)
            .fill(idx % 2 === 0 ? `#${ROW_ALT_BG}` : "white");
          doc.rect(marginL, y, pageW, ROW_H).stroke(`#${BORDER_COLOR}`);

          let x = marginL;
          doc.font("Helvetica").fontSize(7).fillColor("#1a1a1a");
          for (const col of cols) {
            const value = this.resolve(user, col.key);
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

      const totalPages = doc.bufferedPageRange().count;
      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(i);
        doc
          .fontSize(7)
          .fillColor("#888888")
          .font("Helvetica")
          .text(
            `Page ${i + 1} of ${totalPages}  |  User Management System`,
            marginL,
            doc.page.height - 18,
            { align: "center", width: pageW },
          );
      }

      doc.flushPages();
      doc.end();
    });
  }
}

const userExportService = new UserExportService();
export default userExportService;
