import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import mailService from "@/utils/mailer.mts";

let task: cron.ScheduledTask | null = null;

export async function processSubscriptionEmailOutbox(limit = 25) {
  const rows = await prisma.subscriptionEmailOutbox.findMany({
    where: { status: "pending", availableAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" }, take: limit,
  });
  let sent = 0;
  for (const row of rows) {
    const claimed = await prisma.subscriptionEmailOutbox.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "sending", attempts: { increment: 1 } } });
    if (!claimed.count) continue;
    const payload = row.payload as { recipients?: string[]; subject?: string; heading?: string; detail?: string };
    try {
      const recipients = (payload.recipients ?? []).filter((email) => typeof email === "string" && email.includes("@"));
      if (recipients.length) await mailService.sendSubscriptionNotification(recipients, payload.subject ?? "Subscription update", payload.heading ?? "Subscription update", payload.detail ?? "Your SupportMi subscription has changed.");
      await prisma.subscriptionEmailOutbox.update({ where: { id: row.id }, data: { status: "sent", sentAt: new Date(), lastError: null } });
      sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed";
      await prisma.subscriptionEmailOutbox.update({ where: { id: row.id }, data: { status: "pending", availableAt: new Date(Date.now() + Math.min(60, 2 ** Math.min(row.attempts + 1, 6)) * 60_000), lastError: message } });
    }
  }
  return { sent, attempted: rows.length };
}

export function startSubscriptionEmailScheduler() {
  if (task) return;
  task = cron.schedule("*/2 * * * *", () => {
    void processSubscriptionEmailOutbox().catch((error) => console.error("[subscription-email] outbox processing failed", error));
  });
}

export function stopSubscriptionEmailScheduler() {
  task?.stop();
  task = null;
}
