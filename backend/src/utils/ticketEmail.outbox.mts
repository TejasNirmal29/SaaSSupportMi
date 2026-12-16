import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import mailService from "./mailer.mts";

const STALE_CLAIM_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const STANDARD_RETRY_BASE_MS = 30 * 1000;
const STANDARD_RETRY_MAX_MS = 5 * 60 * 1000;
const OTP_RETRY_BASE_MS = 5 * 1000;
const OTP_RETRY_MAX_MS = 60 * 1000;
const VENDOR_ACCESS_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const VENDOR_CLEANUP_BATCH_SIZE = 1000;

let outboxTask: cron.ScheduledTask | null = null;
let vendorCleanupTask: cron.ScheduledTask | null = null;

export function ticketEmailRetryDelayMs(emailType: string, attempt: number): number {
  const isOtp = emailType === "VENDOR_OTP";
  const base = isOtp ? OTP_RETRY_BASE_MS : STANDARD_RETRY_BASE_MS;
  const max = isOtp ? OTP_RETRY_MAX_MS : STANDARD_RETRY_MAX_MS;
  return Math.min(max, base * 2 ** Math.max(0, attempt - 1));
}

/**
 * Purge only vendor sessions and OTP challenges that have been expired or
 * revoked for at least the retention period. Each run is bounded so cleanup
 * cannot turn into a large table-wide delete during normal application work.
 */
export async function cleanupExpiredVendorAccessRecords(
  now = new Date(),
  batchSize = VENDOR_CLEANUP_BATCH_SIZE,
): Promise<{ sessions: number; challenges: number }> {
  const cutoff = new Date(now.getTime() - VENDOR_ACCESS_RETENTION_MS);
  const requestedBatchSize = Number.isFinite(batchSize) ? Math.floor(batchSize) : VENDOR_CLEANUP_BATCH_SIZE;
  const take = Math.min(5000, Math.max(1, requestedBatchSize));
  const [sessions, challenges] = await Promise.all([
    prisma.vendorAccessSession.findMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
      select: { id: true },
      take,
    }),
    prisma.vendorOtpChallenge.findMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { verifiedAt: { lt: cutoff } }] },
      select: { id: true },
      take,
    }),
  ]);

  const [sessionsDeleted, challengesDeleted] = await Promise.all([
    sessions.length
      ? prisma.vendorAccessSession.deleteMany({ where: { id: { in: sessions.map(({ id }) => id) } } })
      : Promise.resolve({ count: 0 }),
    challenges.length
      ? prisma.vendorOtpChallenge.deleteMany({ where: { id: { in: challenges.map(({ id }) => id) } } })
      : Promise.resolve({ count: 0 }),
  ]);
  return { sessions: sessionsDeleted.count, challenges: challengesDeleted.count };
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
  const isReplacementAccess = row.emailType === "VENDOR_ACCESS_RESENT" || row.emailType === "VENDOR_ACCESS_RENEWED";
  if (!isReplacementAccess) {
    await prisma.ticketEmailOutbox.update({
      where: { id: row.id },
      data: { status: "sent", sentAt, claimedAt: null, lastError: null, htmlBody: "" },
    });
    return;
  }

  // Keep the previous secure link working while a replacement is queued or
  // retried. Revoke older grants only after SMTP accepts the replacement.
  const grantPrefix = row.emailType === "VENDOR_ACCESS_RENEWED" ? "vendor-renew:" : "vendor-resend:";
  const grantId = row.dedupeKey.startsWith(grantPrefix)
    ? row.dedupeKey.slice(grantPrefix.length)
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
      data: { status: "sent", sentAt, claimedAt: null, lastError: null, htmlBody: "" },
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

export async function processTicketEmailOutbox(limit = 25, organizationId?: string): Promise<number> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);
  const scope = organizationId ? { organizationId } : {};

  await prisma.ticketEmailOutbox.updateMany({
    where: { ...scope, status: "sending", claimedAt: { lt: staleBefore } },
    data: { status: "pending", claimedAt: null },
  });

  const rows = await prisma.ticketEmailOutbox.findMany({
    where: {
      ...scope,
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
          ...(nextAttempts >= MAX_ATTEMPTS ? { htmlBody: "" } : {}),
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
  if (outboxTask && vendorCleanupTask) return;
  // A 10-second poll keeps ticket notices and vendor OTPs responsive without
  // requiring a separate worker service. Atomic row claims prevent duplicates.
  if (!outboxTask) {
    outboxTask = cron.schedule("*/10 * * * * *", () => {
      void processTicketEmailOutbox(25).catch((err) => {
        console.error("[TicketEmailOutbox] Scheduler error:", err);
      });
    });
  }
  if (!vendorCleanupTask) {
    vendorCleanupTask = cron.schedule("13 * * * *", () => {
      void cleanupExpiredVendorAccessRecords().then(({ sessions, challenges }) => {
        if (sessions || challenges) {
          console.info(`[VendorAccessCleanup] Removed sessions=${sessions} challenges=${challenges}`);
        }
      }).catch((err) => {
        console.error("[VendorAccessCleanup] Scheduler error:", err);
      });
    });
  }
}

export function stopTicketEmailScheduler(): void {
  if (outboxTask) {
    outboxTask.stop();
    outboxTask = null;
  }
  if (vendorCleanupTask) {
    vendorCleanupTask.stop();
    vendorCleanupTask = null;
  }
}
