import nodemailer, { type Transporter } from "nodemailer";
import { APP_NAME, APP_COMPANY, appPublicUrl, mailFromHeader } from "@/lib/appBranding.mts";

/** Public track deep-link when org slug + ticketNo are known. */
export function ticketTrackUrl(
  orgSlug?: string | null,
  ticketNo?: string | null,
  publicId?: string | null,
): string | null {
  if (publicId) return appPublicUrl(`/track?${new URLSearchParams({ id: publicId })}`);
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

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("[mail] SMTP_HOST, SMTP_USER, SMTP_PASS, and a valid SMTP_PORT are required.");
  }

  _transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE.toLowerCase() === "true"
      : port === 465,
    auth: { user, pass },
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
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
    from: mailFromHeader(process.env.SMTP_USER?.trim()),
    to: Array.isArray(to) ? to.join(", ") : to,
    subject,
    html,
    text: htmlToText(html),
  });
}

// ─── Design tokens ────────────────────────────────────────────────────────────
const BRAND = {
  primary: "#701a40",
  primaryDark: "#2d0a1a",
  accent: "#f5b041",
  bg: "#f4f5f7",
  cardBg: "#ffffff",
  textMain: "#171717",
  textMuted: "#5b6472",
  borderLight: "#e5e7eb",
  successGreen: "#047857",
  warningOrange: "#b45309",
  dangerRed: "#b91c1c",
  logoUrl: appPublicUrl("/logo.png"),
} as const;

function htmlToText(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<img\b[^>]*alt=["']([^"']*)["'][^>]*>/gi, "$1")
    .replace(/<\/(?:p|div|tr|h[1-6]|li|table)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&copy;/gi, "©")
    .replace(/&mdash;/gi, "—")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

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
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Arial,Helvetica,sans-serif;color:${BRAND.textMain};">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${BRAND.cardBg};border:1px solid ${BRAND.borderLight};border-radius:12px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="padding:28px 32px 20px;text-align:center;">
              <img
                src="${escape(BRAND.logoUrl)}"
                alt="${APP_NAME}"
                width="180"
                style="display:block;width:180px;height:auto;max-width:100%;margin:0 auto 10px;background:#ffffff;"
              />
              <span style="display:block;font-size:22px;font-weight:700;letter-spacing:0.2px;font-family:Arial,Helvetica,sans-serif;">
                ${APP_NAME}
              </span>
              <span style="display:block;margin-top:4px;font-size:13px;letter-spacing:0.2px;font-family:Arial,Helvetica,sans-serif;color:${BRAND.textMuted};">
                Integrated ticketing and client support
              </span>
            </td>
          </tr>

          <!-- Accent bar -->
          <tr>
            <td style="height:4px;background:${BRAND.accent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 32px 24px;font-family:Arial,Helvetica,sans-serif;">
              <h2 style="margin:0 0 16px;font-size:20px;font-weight:700;color:${accentColor};font-family:Arial,Helvetica,sans-serif;">${escape(title)}</h2>
              ${body}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f7f9fc;border-top:1px solid ${BRAND.borderLight};padding:18px 32px;text-align:center;">
              <p style="margin:0 0 4px;font-size:12px;color:${BRAND.textMuted};font-family:Arial,Helvetica,sans-serif;">
                This is an automated message from ${APP_NAME} — please do not reply directly.
              </p>
              <p style="margin:0;font-size:12px;color:${BRAND.textMuted};font-family:Arial,Helvetica,sans-serif;">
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
  const safeUrl = escape(url);
  return `
    <table cellpadding="0" cellspacing="0" style="margin:24px auto 0;">
      <tr>
        <td style="background:${BRAND.primary};border-radius:8px;">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
            style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:600;
                   color:#ffffff;text-decoration:none;letter-spacing:0.3px;">
            ${escape(label)}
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
  async sendSecurityAlert(recipients: string[], event: string): Promise<void> {
    const body = `<p>${escape(event)}</p><p>If you did not make this change, contact your organization administrator or support immediately.</p>`;
    // Deliver separately so primary and recovery addresses are not disclosed to each other.
    await Promise.all(recipients.map(recipient => sendMail(recipient, `Account security alert | ${APP_NAME}`, layout("Account security alert", body))));
  }
  async sendRecoveryEmailCode(recipient: string, code: string): Promise<void> {
    await sendMail(recipient, `Verify recovery email | ${APP_NAME}`, layout("Verify your recovery email",
      `<p>Enter this code in your account settings to verify your recovery email.</p>
       <p style="font-size:24px;font-weight:700;letter-spacing:4px">${escape(code)}</p>
       <p>This code expires in 10 minutes. If you did not request it, ignore this email.</p>`));
  }

  async sendRecoveryEmailChanged(recipient: string): Promise<void> {
    await sendMail(recipient, `Recovery email updated | ${APP_NAME}`, layout("Recovery email updated",
      "<p>Your account recovery email was updated. If you did not make this change, contact your organization administrator immediately.</p>"));
  }

  async sendTicketVerification(recipient: string, url: string): Promise<void> {
    const body = `<p>Use this link to view your ticket conversation. It expires in 15 minutes.</p>
      ${ctaButton("View ticket details", url)}<p>If you did not request this link, you can ignore this email.</p>`;
    await sendMail(recipient, `Verify ticket access | ${APP_NAME}`, layout("Verify ticket access", body));
  }

  /** Send already-rendered HTML from durable lifecycle outboxes. */
  async sendRenderedMail(
    recipient: string | string[],
    subject: string,
    html: string,
  ): Promise<void> {
    await sendMail(recipient, subject, html);
  }

  async sendPasswordReset(
    recipient: string,
    name: string,
    resetUrl: string,
    expiresIn: string,
  ): Promise<void> {
    const body = `
      <p style="font-size:15px;line-height:1.75;margin:0 0 8px;color:${BRAND.textMain};">
        Hello <strong>${escape(name)}</strong>,
      </p>
      <p style="font-size:15px;line-height:1.75;margin:0;color:${BRAND.textMuted};">
        You requested a password reset for your ${APP_NAME} account. Use the secure link below to choose a new password.
      </p>
      ${ctaButton("Reset your password", resetUrl)}
      <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:${BRAND.textMuted};">
        This link expires in ${escape(expiresIn)} and can only be used once. If you did not request this, you can ignore this email.
      </p>
      <p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:${BRAND.textMuted};">
        If the button does not work, copy this address into your browser:<br/>
        <a href="${escape(resetUrl)}" style="color:${BRAND.primary};word-break:break-all;">${escape(resetUrl)}</a>
      </p>`;

    await sendMail(recipient, `Password reset request | ${APP_NAME}`, layout("Reset your password", body));
  }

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
    await sendMail(recipient, `Set up your ${APP_NAME} account`, layout(`Your ${APP_NAME} invitation`, body));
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
