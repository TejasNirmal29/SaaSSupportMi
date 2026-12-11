import { appPublicUrl } from "../lib/appBranding.mts";

function esc(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeMailSubject(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 240);
}

function wrapLayout(title: string, body: string, accent = "#701a40"): string {
  const logo = appPublicUrl("/logo.png");
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2937;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
    <tr><td align="center">
      <table width="620" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb;">
        <tr>
          <td bgcolor="${accent}" style="background:${accent};padding:20px 24px;color:#ffffff;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
              <tr>
                <td bgcolor="#ffffff" style="background:#ffffff;padding:5px 7px;border-radius:6px;vertical-align:middle;">
                  <img src="${esc(logo)}" alt="SupportMI" width="28" height="28" style="display:block;width:28px;height:28px;" />
                </td>
                <td style="padding-left:12px;color:#ffffff;font-size:18px;font-weight:700;vertical-align:middle;">${esc(title)}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr><td style="padding:24px;">${body}</td></tr>
        <tr>
          <td style="padding:14px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
            SupportMI Service Management &bull; Automated notification. Do not share confidential links.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export interface VendorAssignmentEmailData {
  organizationName: string;
  ticketNo: string;
  subject: string;
  description: string;
  branchName: string;
  branchCode?: string | null;
  branchAddress?: string | null;
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  vendorName: string;
  serviceCategory?: string | null;
  priority: string;
  assignedAt: Date;
  responseDeadline?: Date | null;
  resolutionDeadline?: Date | null;
  instructions?: string | null;
  accessUrl: string;
  validityDays: number;
}

export function buildVendorAssignmentEmail(d: VendorAssignmentEmailData): { subject: string; html: string } {
  const subject = `[SupportMI] New Service Ticket Assigned — ${d.ticketNo}`;
  const fmt = (dt?: Date | null) => (dt ? dt.toISOString().replace("T", " ").slice(0, 16) + " UTC" : "N/A");
  const body = `
    <p style="margin-top:0;">Hello <strong>${esc(d.vendorName)}</strong>,</p>
    <p>A service ticket has been assigned to you by <strong>${esc(d.organizationName)}</strong>.</p>
    <table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:16px 0;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="font-weight:600;width:180px;">Ticket Number</td><td>${esc(d.ticketNo)}</td></tr>
      <tr><td style="font-weight:600;">Ticket Title</td><td>${esc(d.subject)}</td></tr>
      <tr><td style="font-weight:600;">Priority</td><td>${esc(d.priority)}</td></tr>
      <tr><td style="font-weight:600;">Service Category</td><td>${esc(d.serviceCategory || "General")}</td></tr>
      <tr><td style="font-weight:600;">Branch</td><td>${esc(d.branchName)}${d.branchCode ? ` (${esc(d.branchCode)})` : ""}</td></tr>
      <tr><td style="font-weight:600;">Branch Address</td><td>${esc(d.branchAddress || "N/A")}</td></tr>
      <tr><td style="font-weight:600;">Site Contact</td><td>${esc(d.siteContactName || "N/A")} ${d.siteContactPhone ? `(${esc(d.siteContactPhone)})` : ""}</td></tr>
      <tr><td style="font-weight:600;">Assigned At</td><td>${fmt(d.assignedAt)}</td></tr>
      ${d.responseDeadline ? `<tr><td style="font-weight:600;">Response Deadline</td><td>${fmt(d.responseDeadline)}</td></tr>` : ""}
      <tr><td style="font-weight:600;">Resolution Deadline</td><td>${fmt(d.resolutionDeadline)}</td></tr>
    </table>
    <p style="font-weight:600;margin-bottom:6px;">Issue Description</p>
    <div style="padding:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;white-space:pre-wrap;font-size:14px;">${esc(d.description)}</div>
    ${d.instructions ? `<p style="font-weight:600;margin:14px 0 6px;">Special Instructions</p><div style="padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;white-space:pre-wrap;font-size:14px;">${esc(d.instructions)}</div>` : ""}
    <div style="text-align:center;margin:24px 0;">
      <a href="${esc(d.accessUrl)}" style="display:inline-block;background:#701a40;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:15px;">View and Update Ticket</a>
    </div>
    <p style="font-size:13px;color:#4b5563;line-height:1.5;">
      Click the link above to view and update this service ticket. Verify your email address using the OTP sent to your registered email. No SupportMI account or password is required. Your access is valid for ${d.validityDays} days and can be renewed while the ticket remains open. Access will be revoked when the ticket is closed or reassigned.
    </p>
  `;
  return { subject: safeMailSubject(subject), html: wrapLayout(`Service Ticket Assigned — ${d.ticketNo}`, body) };
}

export function buildVendorOtpEmail(ticketNo: string, otp: string): { subject: string; html: string } {
  const subject = `[SupportMI] Verification OTP for Ticket ${ticketNo}`;
  const body = `
    <p>Use the following One-Time Password (OTP) to verify your email and access ticket <strong>${esc(ticketNo)}</strong>:</p>
    <div style="text-align:center;margin:20px 0;">
      <span style="display:inline-block;font-size:28px;font-weight:700;letter-spacing:6px;padding:12px 24px;background:#f3f4f6;border-radius:8px;border:1px solid #d1d5db;color:#111827;">${esc(otp)}</span>
    </div>
    <p style="font-size:13px;color:#6b7280;">This OTP expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
  `;
  return { subject: safeMailSubject(subject), html: wrapLayout("Email Verification OTP", body) };
}

export function buildVendorLifecycleEmail(opts: {
  subject: string;
  title: string;
  message: string;
  actionUrl?: string;
  actionLabel?: string;
}): { subject: string; html: string } {
  const message = opts.message
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${esc(paragraph).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  const btn = opts.actionUrl && opts.actionLabel
    ? `<div style="text-align:center;margin:20px 0;"><a href="${esc(opts.actionUrl)}" style="display:inline-block;background:#701a40;color:#ffffff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;">${esc(opts.actionLabel)}</a></div>`
    : "";
  return {
    subject: safeMailSubject(opts.subject),
    html: wrapLayout(opts.title, `<div style="font-size:14px;line-height:1.6;">${message}</div>${btn}`),
  };
}
