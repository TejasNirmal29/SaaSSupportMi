import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import mailService from "./mailer.mts";

const STALE_CLAIM_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

let outboxTask: cron.ScheduledTask | null = null;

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
      await prisma.ticketEmailOutbox.update({
        where: { id: row.id },
        data: { status: "sent", sentAt: new Date(), claimedAt: null, lastError: null },
      });
      sentCount++;
    } catch (err) {
      const nextAttempts = row.attempts + 1;
      const backoffMins = Math.min(60, 2 ** Math.min(nextAttempts, 6));
      const nextAvailable = new Date(Date.now() + backoffMins * 60_000);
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
    }
  }
  return sentCount;
}

export function startTicketEmailScheduler(): void {
  if (outboxTask) return;
  outboxTask = cron.schedule("*/1 * * * *", () => {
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
