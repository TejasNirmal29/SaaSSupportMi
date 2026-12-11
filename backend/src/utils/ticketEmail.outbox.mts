import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import mailService from "./mailer.mts";

const STALE_CLAIM_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const STANDARD_RETRY_BASE_MS = 30 * 1000;
const STANDARD_RETRY_MAX_MS = 5 * 60 * 1000;
const OTP_RETRY_BASE_MS = 5 * 1000;
const OTP_RETRY_MAX_MS = 60 * 1000;

let outboxTask: cron.ScheduledTask | null = null;

export function ticketEmailRetryDelayMs(emailType: string, attempt: number): number {
  const isOtp = emailType === "VENDOR_OTP";
  const base = isOtp ? OTP_RETRY_BASE_MS : STANDARD_RETRY_BASE_MS;
  const max = isOtp ? OTP_RETRY_MAX_MS : STANDARD_RETRY_MAX_MS;
  return Math.min(max, base * 2 ** Math.max(0, attempt - 1));
}

function mailErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "UNKNOWN";
  const value = (error as { code?: unknown; responseCode?: unknown }).code ??
    (error as { responseCode?: unknown }).responseCode;
  if (typeof value !== "string" && typeof value !== "number") return "UNKNOWN";
  const safe = String(value);
  return /^[A-Za-z0-9_-]{1,40}$/.test(safe) ? safe : "UNKNOWN";
}

async function markTicketEmailSent(row: { id: string; emailType: string; dedupeKey: string }, sentAt: Date) {
  if (row.emailType !== "VENDOR_ACCESS_RESENT") {
    await prisma.ticketEmailOutbox.update({
      where: { id: row.id },
      data: { status: "sent", sentAt, claimedAt: null, lastError: null },
    });
    return;
  }

  // Keep the previous secure link working while a replacement is queued or
  // retried. Revoke older grants only after SMTP accepts the replacement.
  const grantId = row.dedupeKey.startsWith("vendor-resend:")
    ? row.dedupeKey.slice("vendor-resend:".length)
    : "";
  await prisma.$transaction(async (tx) => {
    if (grantId) {
      const replacement = await tx.vendorAccessGrant.findUnique({
        where: { id: grantId },
        select: {
          id: true,
          assignmentId: true,
          recipientEmail: true,
          revokedAt: true,
          expiresAt: true,
          createdAt: true,
          assignment: { select: { isActive: true } },
          ticket: { select: { status: true, deletedAt: true } },
        },
      });
      if (
        replacement && !replacement.revokedAt && replacement.expiresAt > sentAt &&
        replacement.assignment.isActive && replacement.ticket.status !== "CLOSED" &&
        !replacement.ticket.deletedAt
      ) {
        const previousGrants = {
          assignmentId: replacement.assignmentId,
          recipientEmail: replacement.recipientEmail,
          createdAt: { lt: replacement.createdAt },
          id: { not: replacement.id },
          revokedAt: null,
        };
        await tx.vendorAccessGrant.updateMany({
          where: previousGrants,
          data: { revokedAt: sentAt, revokeReason: "Replaced after access email sent" },
        });
        await tx.vendorAccessSession.updateMany({
          where: {
            revokedAt: null,
            grant: {
              assignmentId: replacement.assignmentId,
              recipientEmail: replacement.recipientEmail,
              createdAt: { lt: replacement.createdAt },
              id: { not: replacement.id },
            },
          },
          data: { revokedAt: sentAt },
        });
      }
    }
    await tx.ticketEmailOutbox.update({
      where: { id: row.id },
      data: { status: "sent", sentAt, claimedAt: null, lastError: null },
    });
  });
}

export interface EnqueueTicketEmailInput {
  organizationId: string;
  ticketId?: string | null;
  dedupeKey: string;
  emailType: string;
  recipientEmail: string;
  subject: string;
  htmlBody: string;
}

/**
 * Enqueue a ticket-lifecycle email into TicketEmailOutbox.
 * Safe to call after a committed ticket transaction; failures never roll back ticket updates.
 */
export async function enqueueTicketEmail(
  input: EnqueueTicketEmailInput,
  transaction?: Pick<typeof prisma, "ticketEmailOutbox">,
): Promise<void> {
  const recipientEmail = input.recipientEmail.trim().toLowerCase();
  if (!recipientEmail) return;
  try {
    const client = transaction ?? prisma;
    await client.ticketEmailOutbox.upsert({
      where: { dedupeKey: input.dedupeKey },
      update: {},
      create: {
        organizationId: input.organizationId,
        ticketId: input.ticketId ?? null,
        dedupeKey: input.dedupeKey,
        emailType: input.emailType,
        recipientEmail,
        subject: input.subject,
        htmlBody: input.htmlBody,
        status: "pending",
      },
    });
  } catch (err) {
    if (transaction) throw err;
    console.error("[TicketEmailOutbox] Failed to enqueue email:", input.dedupeKey, err);
  }
}

export async function processTicketEmailOutbox(limit = 25): Promise<number> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);

  await prisma.ticketEmailOutbox.updateMany({
    where: { status: "sending", claimedAt: { lt: staleBefore } },
    data: { status: "pending", claimedAt: null },
  });

  const rows = await prisma.ticketEmailOutbox.findMany({
    where: {
      status: "pending",
      availableAt: { lte: now },
      attempts: { lt: MAX_ATTEMPTS },
    },
    orderBy: [{ availableAt: "asc" }, { createdAt: "asc" }],
    take: limit,
  });

  let sentCount = 0;
  for (const row of rows) {
    const claimed = await prisma.ticketEmailOutbox.updateMany({
      where: { id: row.id, status: "pending" },
      data: { status: "sending", claimedAt: new Date() },
    });
    if (claimed.count === 0) continue;

    try {
      await mailService.sendRenderedMail(row.recipientEmail, row.subject, row.htmlBody);
      const sentAt = new Date();
      await markTicketEmailSent(row, sentAt);
      console.info(
        `[TicketEmailOutbox] Delivered type=${row.emailType} attempts=${row.attempts} queueDelayMs=${sentAt.getTime() - row.createdAt.getTime()}`,
      );
      sentCount++;
    } catch (err) {
      const nextAttempts = row.attempts + 1;
      const retryDelayMs = ticketEmailRetryDelayMs(row.emailType, nextAttempts);
      const nextAvailable = new Date(Date.now() + retryDelayMs);
      await prisma.ticketEmailOutbox.update({
        where: { id: row.id },
        data: {
          status: nextAttempts >= MAX_ATTEMPTS ? "failed" : "pending",
          attempts: nextAttempts,
          availableAt: nextAvailable,
          claimedAt: null,
          lastError: (err instanceof Error ? err.message : String(err)).slice(0, 500),
        },
      });
      console.error(
        `[TicketEmailOutbox] Delivery failed type=${row.emailType} attempt=${nextAttempts}/${MAX_ATTEMPTS} retryInMs=${retryDelayMs} code=${mailErrorCode(err)}`,
      );
    }
  }
  return sentCount;
}

export function startTicketEmailScheduler(): void {
  if (outboxTask) return;
  // A 10-second poll keeps ticket notices and vendor OTPs responsive without
  // requiring a separate worker service. Atomic row claims prevent duplicates.
  outboxTask = cron.schedule("*/10 * * * * *", () => {
    void processTicketEmailOutbox(25).catch((err) => {
      console.error("[TicketEmailOutbox] Scheduler error:", err);
    });
  });
}

export function stopTicketEmailScheduler(): void {
  if (outboxTask) {
    outboxTask.stop();
    outboxTask = null;
  }
}
