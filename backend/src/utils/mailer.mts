import nodemailer, { type Transporter } from "nodemailer";
import { APP_NAME, APP_COMPANY, appPublicUrl, mailFromHeader } from "@/lib/appBranding.mts";

/** Public track deep-link when org slug + ticketNo are known. */
export function ticketTrackUrl(
  orgSlug?: string | null,
  ticketNo?: string | null,
): string | null {
  if (!orgSlug || !ticketNo) return null;
  const qs = new URLSearchParams({
    org: String(orgSlug).toLowerCase(),
    ticket: String(ticketNo).toUpperCase(),
  });
  return appPublicUrl(`/track?${qs.toString()}`);
}

// ─── Transporter (singleton) ──────────────────────────────────────────────────
let _transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (_transporter) return _transporter;

  _transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  return _transporter;
}

// ─── Base send ────────────────────────────────────────────────────────────────
async function sendMail(
  to: string | string[],
  subject: string,
  html: string,
): Promise<void> {
  await getTransporter().sendMail({
    from: mailFromHeader(process.env.SMTP_USER),
    to: Array.isArray(to) ? to.join(", ") : to,
    subject,
    html,
  });
}

// ─── Design tokens ────────────────────────────────────────────────────────────
const BRAND = {
  primary: "#004a99", // brand blue (matches theme-color in index.html)
  primaryDark: "#003070", // darker shade for hover/accents
  accent: "#0072d6", // lighter CTA blue
  bg: "#f0f4f8",
  cardBg: "#ffffff",
  textMain: "#1a1a2e",
  textMuted: "#5a6a7e",
  borderLight: "#dce6f0",
  successGreen: "#1b7f4a",
  warningOrange: "#c45c00",
  dangerRed: "#b91c1c",
  logoUrl:
    "https://static.wixstatic.com/media/474ff4_238fcb37b31f436bb6e48f71175358f2~mv2.png/v1/fill/w_350,h_175,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/logo.png",
} as const;

// ─── Layout wrapper ───────────────────────────────────────────────────────────
function layout(
  title: string,
  body: string,
  accentColor: string = BRAND.primary,
): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:'Times New Roman',Times,serif;color:${BRAND.textMain};">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${BRAND.cardBg};border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,74,153,0.10);">

          <!-- Header -->
          <tr>
            <td style="padding:32px 32px 20px;text-align:center;">
              <img
                src="${BRAND.logoUrl}"
                alt="${APP_NAME}"
                width="180"
                height="100"
                style="display:block;margin:0 auto 10px;border-radius:10px;object-fit:contain;"
              />
              <span style="display:block;font-size:22px;font-weight:700;letter-spacing:0.5px;font-family:'Times New Roman',Times,serif;">
                ${APP_NAME}
              </span>
              <span style="display:block;margin-top:4px;font-size:13px;letter-spacing:0.3px;font-family:'Times New Roman',Times,serif;">
                Integrated Ticketing &amp; Client Support Platform
              </span>
            </td>
          </tr>

          <!-- Accent bar -->
          <tr>
            <td style="height:3px;background:linear-gradient(90deg,${BRAND.accent},${BRAND.primaryDark});"></td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 32px 24px;font-family:'Times New Roman',Times,serif;">
              <h2 style="margin:0 0 16px;font-size:20px;font-weight:700;color:${accentColor};font-family:'Times New Roman',Times,serif;">${title}</h2>
              ${body}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f7f9fc;border-top:1px solid ${BRAND.borderLight};padding:18px 32px;text-align:center;">
              <p style="margin:0 0 4px;font-size:12px;color:${BRAND.textMuted};font-family:'Times New Roman',Times,serif;">
                This is an automated message from ${APP_NAME} — please do not reply directly.
              </p>
              <p style="margin:0;font-size:12px;color:${BRAND.textMuted};font-family:'Times New Roman',Times,serif;">
                &copy; ${new Date().getFullYear()} ${APP_COMPANY}. All rights reserved. &nbsp;|&nbsp;
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
// ─── Info table (ticket details box) ─────────────────────────────────────────
// Values that contain raw HTML (e.g. badge spans) are passed as-is.
// Plain string values are HTML-escaped automatically.
function escape(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function trackTicketCta(orgSlug?: string | null, ticketNo?: string | null): string {
  const url = ticketTrackUrl(orgSlug, ticketNo);
  if (!url) return "";
  return `
      <p style="margin:20px 0 0;text-align:center;">
        <a href="${escape(url)}"
           style="display:inline-block;padding:12px 22px;background:${BRAND.primary};color:#fff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
          Track ticket status
        </a>
      </p>
      <p style="margin:10px 0 0;font-size:12px;color:${BRAND.textMuted};text-align:center;">
        Or open: <a href="${escape(url)}" style="color:${BRAND.accent};">${escape(url)}</a>
      </p>`;
}

function infoTable(
  fields: Record<string, string>,
  rawFields: string[] = [],
): string {
  const rows = Object.entries(fields)
    .map(([k, v]) => {
      const safeVal = rawFields.includes(k) ? v : escape(v);
      return `
        <tr>
          <td style="padding:9px 14px;font-size:13px;font-weight:600;color:${BRAND.textMuted};white-space:nowrap;width:150px;border-bottom:1px solid ${BRAND.borderLight};">
            ${escape(k)}
          </td>
          <td style="padding:9px 14px;font-size:13px;color:${BRAND.textMain};border-bottom:1px solid ${BRAND.borderLight};">
            ${safeVal}
          </td>
        </tr>`;
    })
    .join("");

  return `
    <table width="100%" cellpadding="0" cellspacing="0"
      style="border-collapse:collapse;border:1px solid ${BRAND.borderLight};border-radius:8px;
             overflow:hidden;margin:20px 0;font-size:13px;background:#f7fafd;">
      ${rows}
    </table>`;
}

// ─── Priority badge ───────────────────────────────────────────────────────────
function priorityBadge(priority: string): string {
  const map: Record<string, { bg: string; color: string }> = {
    URGENT: { bg: "#fef2f2", color: "#b91c1c" },
    HIGH: { bg: "#fff7ed", color: "#c45c00" },
    MEDIUM: { bg: "#eff6ff", color: "#1d4ed8" },
    LOW: { bg: "#f0fdf4", color: "#166534" },
  };
  const style = map[priority.toUpperCase()] ?? {
    bg: "#f1f5f9",
    color: "#475569",
  };
  return `<span style="display:inline-block;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700;
    background:${style.bg};color:${style.color};letter-spacing:0.3px;">${escape(priority)}</span>`;
}

// ─── Divider ──────────────────────────────────────────────────────────────────
function divider(): string {
  return `<hr style="border:none;border-top:1px solid ${BRAND.borderLight};margin:24px 0;"/>`;
}

// ─── Call-to-action button ────────────────────────────────────────────────────
function ctaButton(label: string, url: string): string {
  return `
    <table cellpadding="0" cellspacing="0" style="margin:24px auto 0;">
      <tr>
        <td style="background:${BRAND.primary};border-radius:8px;">
          <a href="${url}" target="_blank"
            style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:600;
                   color:#ffffff;text-decoration:none;letter-spacing:0.3px;">
            ${label}
          </a>
        </td>
      </tr>
    </table>`;
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── Payload interfaces ───────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

export interface TicketCreatedPayload {
  ticketNo: string;
  subject: string;
  /** TicketPriority enum value as string e.g. "HIGH" */
  priority: string;
  /** Customer company name (absent for internal tickets) */
  companyName?: string | null;
  /** Ticket category name */
  serviceName?: string | null;
  /** Actor name who raised the ticket */
  createdBy: string;
  pocName: string;
  pocEmail: string;
  pocPhone: string;
  /** Organization slug for public track link */
  orgSlug?: string | null;
}

export interface TechnicianAssignedPayload {
  ticketNo: string;
  subject: string;
  companyName?: string | null;
  serviceName?: string | null;
  technicianName: string;
  /** Pass true when this is a reassignment */
  isReassignment?: boolean;
  orgSlug?: string | null;
}

export interface TicketClosedPayload {
  ticketNo: string;
  subject: string;
  /** Customer company name (absent for internal tickets) */
  companyName?: string | null;
  /** Actor name who closed the ticket */
  closedBy: string;
  /** Resolution summary */
  resolution?: string;
  orgSlug?: string | null;
}

export interface EscalationPayload {
  ticketNo: string;
  subject: string;
  companyName?: string | null;
  priority: string;
  hoursElapsed: number;
  /** SuperAdminLevel enum value e.g. "LEVEL_1" */
  level: string;
}

export interface TechnicianReminderPayload {
  ticketNo: string;
  subject: string;
  companyName?: string | null;
  technicianName: string;
  hoursElapsed: number;
}
// ══════════════════════════════════════════════════════════════════════════════
// ─── MailService ──────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

class MailService {
  // ── Ticket created ────────────────────────────────────────────────────────
  // Recipients: customer POC
  // Triggered by: TicketService.createTicket
  async sendTicketCreated(
    recipients: string[],
    payload: TicketCreatedPayload,
  ): Promise<void> {
    const body = `
      <p style="font-size:15px;line-height:1.75;margin:0 0 8px;color:${BRAND.textMain};">
        Dear <strong>${escape(payload.pocName)}</strong>,
      </p>
      <p style="font-size:15px;line-height:1.75;margin:0 0 4px;color:${BRAND.textMuted};">
        A new support ticket has been successfully raised on your behalf.
        Our team will review it and assign a technician shortly.
      </p>
      ${divider()}
      ${infoTable(
        {
          "Ticket No": payload.ticketNo,
          Subject: payload.subject,
          ...(payload.serviceName ? { Category: payload.serviceName } : {}),
          ...(payload.companyName ? { Company: payload.companyName } : {}),
          Priority: payload.priority, // rendered as badge below via rawFields
          "Raised By": payload.createdBy,
          "POC Name": payload.pocName,
          "POC Email": payload.pocEmail,
          "POC Phone": payload.pocPhone,
        },
        ["Priority"],
      ).replace(
        // Replace Priority cell value with a styled badge
        escape(payload.priority),
        priorityBadge(payload.priority),
      )}
      ${trackTicketCta(payload.orgSlug, payload.ticketNo)}
     `;

    await sendMail(
      recipients,
      `Ticket Raised — ${payload.ticketNo} | ${APP_NAME}`,
      layout("New Support Ticket Raised", body),
    );
  }

  // ── User/assignee assigned ────────────────────────────────────────────────
  // Recipients: customer POC
  // Triggered by: TicketService.assignTechnician
  async sendUserAssigned(
    recipients: string[],
    payload: TechnicianAssignedPayload,
  ): Promise<void> {
    const heading = payload.isReassignment
      ? "Assignee Reassigned to Your Ticket"
      : "Assignee Assigned to Your Ticket";

    const body = `
      <p style="font-size:15px;line-height:1.75;margin:0 0 4px;color:${BRAND.textMuted};">
        ${
          payload.isReassignment
            ? "A new assignee has been assigned to your open ticket. They will be in touch shortly."
            : "A user has been assigned to your ticket and will be in touch with you shortly to schedule the visit."
        }
      </p>
      ${divider()}
      ${infoTable({
        "Ticket No": payload.ticketNo,
        Subject: payload.subject,
        ...(payload.companyName ? { Company: payload.companyName } : {}),
        ...(payload.serviceName ? { Category: payload.serviceName } : {}),
        Assignee: payload.technicianName,
      })}
      ${trackTicketCta(payload.orgSlug, payload.ticketNo)}
     `;

    await sendMail(
      recipients,
      `${payload.isReassignment ? "Assignee Reassigned" : "Assignee Assigned"} — ${payload.ticketNo} | ${APP_NAME}`,
      layout(heading, body),
    );
  }

  /** @deprecated Use sendUserAssigned */
  async sendTechnicianAssigned(
    recipients: string[],
    payload: TechnicianAssignedPayload,
  ): Promise<void> {
    return this.sendUserAssigned(recipients, payload);
  }

  // ── Ticket closed ─────────────────────────────────────────────────────────
  // Recipients: customer POC
  // Triggered by: TicketService.closeTicket
  async sendTicketClosed(
    recipients: string[],
    payload: TicketClosedPayload,
  ): Promise<void> {
    const closedFields: Record<string, string> = {
      "Ticket No": payload.ticketNo,
      Subject: payload.subject,
      ...(payload.companyName ? { Company: payload.companyName } : {}),
      "Closed By": payload.closedBy,
    };
    if (payload.resolution) closedFields["Resolution"] = payload.resolution;

    const body = `
      <p style="font-size:15px;line-height:1.75;margin:0 0 4px;color:${BRAND.textMuted};">
        Your support ticket has been marked as <strong style="color:${BRAND.successGreen};">Resolved</strong>.
        Thank you for choosing ${APP_NAME}. We hope your issue has been addressed to your satisfaction.
      </p>
      ${divider()}
      ${infoTable(closedFields)}
      ${trackTicketCta(payload.orgSlug, payload.ticketNo)}
  `;

    await sendMail(
      recipients,
      `Ticket Resolved — ${payload.ticketNo} | ${APP_NAME}`,
      layout("Your Ticket Has Been Resolved", body, BRAND.successGreen),
    );
  }

  async sendTicketComment(
    recipients: string[],
    payload: {
      ticketNo: string;
      subject: string;
      comment: string;
      authorName: string;
      organizationSlug?: string | null;
    },
  ): Promise<void> {
    const safeComment = escape(payload.comment).replace(/\r?\n/g, "<br/>");
    const body = `
      <p style="font-size:15px;line-height:1.75;color:${BRAND.textMuted};">
        ${escape(payload.authorName)} from the support team replied to your ticket.
      </p>
      ${infoTable({ "Ticket No": payload.ticketNo, Subject: payload.subject })}
      <div style="padding:16px;background:#f7f9fc;border:1px solid ${BRAND.borderLight};border-radius:8px;color:${BRAND.textMain};line-height:1.7;">
        ${safeComment}
      </div>
      ${trackTicketCta(payload.organizationSlug, payload.ticketNo)}
    `;

    await sendMail(
      recipients,
      `New reply on ticket ${payload.ticketNo} | ${APP_NAME}`,
      layout("A reply was added to your support ticket", body),
    );
  }

  // ── Escalation reminder ───────────────────────────────────────────────────
  // Recipients: Super Admin(s) at the matching level
  // Triggered by: escalation cron job
  async sendEscalation(
    recipients: string[],
    payload: EscalationPayload,
  ): Promise<void> {
    const urgencyColor =
      payload.hoursElapsed >= 48
        ? BRAND.dangerRed
        : payload.hoursElapsed >= 24
          ? BRAND.warningOrange
          : "#d97706";

    const levelLabel = payload.level.replace("_", " "); // "LEVEL_1" → "LEVEL 1"

    const body = `
      <div style="background:${urgencyColor};color:#fff;padding:14px 18px;border-radius:8px;
                  margin-bottom:20px;font-size:15px;font-weight:600;line-height:1.5;">
        ⚠&nbsp; Escalation Alert — Ticket unresolved for
        <strong>${payload.hoursElapsed} hours</strong>
      </div>
      <p style="font-size:15px;line-height:1.75;margin:0 0 4px;color:${BRAND.textMuted};">
        The following ticket has exceeded the expected resolution time and has been automatically
        escalated to <strong>${escape(levelLabel)}</strong>.
        Please review and take immediate action.
      </p>
      ${divider()}
      ${infoTable(
        {
          "Ticket No": payload.ticketNo,
          Subject: payload.subject,
          ...(payload.companyName ? { Company: payload.companyName } : {}),
          Priority: payload.priority,
          "Hours Elapsed": `${payload.hoursElapsed}h`,
          "Escalation Level": levelLabel,
        },
        ["Priority"],
      ).replace(escape(payload.priority), priorityBadge(payload.priority))}
      <p style="font-size:13px;line-height:1.7;color:${BRAND.textMuted};margin:8px 0 0;">
        Please log in to the admin portal to assign or reassign a user and update the ticket status.
      </p>
      ${ctaButton("Go to Organization Portal", appPublicUrl("/auth/org"))}`;

    await sendMail(
      recipients,
      `⚠ Escalation Alert — ${payload.ticketNo} (${payload.hoursElapsed}h unresolved) | ${APP_NAME}`,
      layout("Ticket Escalation Alert", body, urgencyColor),
    );
  }
  async sendUserInvitation(recipient: string, name: string, setupUrl: string): Promise<void> {
    const body = `<p style="font-size:15px;line-height:1.75;color:${BRAND.textMain};">Dear <strong>${escape(name)}</strong>, an account has been created for you in ${APP_NAME}. Set a password using the secure link below. The link expires and can only be used once.</p>${ctaButton("Set your password", setupUrl)}<p style="font-size:13px;color:${BRAND.textMuted};">If you did not expect this invitation, you can ignore this email.</p>`;
    await sendMail(recipient, `Set up your ${APP_NAME} account`, layout("Your SupportMI invitation", body));
  }

  async sendUserReminder(
    recipients: string[],
    payload: TechnicianReminderPayload,
  ): Promise<void> {
    const body = `
    <p style="font-size:15px;line-height:1.75;margin:0 0 4px;color:${BRAND.textMuted};">
      The following ticket assigned to <strong>${escape(payload.technicianName)}</strong>
      has been open for <strong>${payload.hoursElapsed} hours</strong> without resolution.
      Please update the status or escalate if needed.
    </p>
    ${divider()}
    ${infoTable({
      "Ticket No": payload.ticketNo,
      Subject: payload.subject,
      ...(payload.companyName ? { Company: payload.companyName } : {}),
      Assignee: payload.technicianName,
      "Hours Open": `${payload.hoursElapsed}h`,
    })}
    ${ctaButton("View Ticket", appPublicUrl())}
  `;

    await sendMail(
      recipients,
      `Reminder: Open Ticket ${payload.ticketNo} (${payload.hoursElapsed}h) | ${APP_NAME}`,
      layout("Open Ticket Reminder", body, BRAND.warningOrange),
    );
  }

  /** @deprecated Use sendUserReminder */
  async sendTechnicianReminder(
    recipients: string[],
    payload: TechnicianReminderPayload,
  ): Promise<void> {
    return this.sendUserReminder(recipients, payload);
  }

  async sendSubscriptionNotification(recipients: string[], subject: string, heading: string, detail: string): Promise<void> {
    const body = `<p style="font-size:15px;line-height:1.75;color:${BRAND.textMuted};">${escape(detail)}</p>${ctaButton("Open SupportMi", appPublicUrl("/auth/login"))}`;
    await sendMail(recipients, `${subject} | ${APP_NAME}`, layout(heading, body));
  }
}

export default new MailService();
