import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import mailService from "@/utils/mailer.mts";
import { NotificationType } from "@prisma/client.ts";

let task: cron.ScheduledTask | null = null;

export async function queueSubscriptionExpiryReminders() {
  const now = new Date();
  const subscriptions = await prisma.organizationSubscription.findMany({
    where: { status: { in: ["active", "authenticated", "trialing", "pending", "halted"] } },
    include: { plan: { select: { name: true } }, organization: { include: { subscriptions: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true } }, users: { where: { role: "ORG_ADMIN", isActive: true,
      OR: [{ orgRoleId: null }, { orgRole: { portalAccess: true } }] }, select: { id: true, email: true } } } } },
  });
  for (const subscription of subscriptions) {
    if (subscription.organization.subscriptions[0]?.id !== subscription.id) continue;
    const end = subscription.status === "trialing" ? subscription.trialEndsAt : subscription.currentEnd;
    if (!end) continue;
    const isTrial = subscription.status === "trialing";
    if (end <= now && !isTrial) continue;
    const days = Math.ceil((end.getTime() - now.getTime()) / 86_400_000);
    const windowDays = isTrial
      ? days <= 0 ? 0 : days <= 1 ? 1 : days <= 3 ? 3 : days <= 7 ? 7 : null
      : days <= 3 ? 3 : days <= 10 ? 10 : null;
    if (windowDays == null) continue;
    const title = windowDays === 0 ? `${subscription.plan.name} trial has ended` : `${subscription.plan.name} plan ends in ${windowDays} days`;
    const detail = `Your ${subscription.plan.name} access ends on ${end.toLocaleDateString("en-IN")}. Review Billing to upgrade or renew before access is interrupted.`;
    const legacyKey = `${subscription.id}:expiry:${windowDays}`;
    const notificationKey = `${legacyKey}:${end.toISOString()}`;
    await prisma.$transaction(async (tx) => {
      if (isTrial && windowDays === 0) {
        const expired = await tx.organizationSubscription.updateMany({ where: { id: subscription.id, status: "trialing", trialEndsAt: { lte: now } }, data: { status: "expired" } });
        if (!expired.count) return;
      }
      const legacy = await tx.notification.findMany({ where: {
        organizationId: subscription.organizationId, entityId: legacyKey,
        type: NotificationType.SUBSCRIPTION_EXPIRING, createdAt: { gte: new Date(end.getTime() - 11 * 86_400_000) },
      }, select: { recipientId: true } });
      const alreadyNotified = new Set(legacy.map((row) => row.recipientId));
      await tx.notification.createMany({
        data: subscription.organization.users.filter((user) => !alreadyNotified.has(user.id)).map((user) => ({
          type: NotificationType.SUBSCRIPTION_EXPIRING, title, body: detail,
          entityType: "OrganizationSubscription", entityId: subscription.id,
          eventKey: `${notificationKey}:${user.id}`, organizationId: subscription.organizationId, recipientId: user.id,
        })), skipDuplicates: true,
      });
      if (isTrial || windowDays === 3) {
        const oldEmail = await tx.subscriptionEmailOutbox.findUnique({ where: { dedupeKey: legacyKey }, select: { createdAt: true } });
        if (!oldEmail || oldEmail.createdAt < new Date(end.getTime() - 11 * 86_400_000)) {
          await tx.subscriptionEmailOutbox.upsert({
            where: { dedupeKey: notificationKey },
            create: { dedupeKey: notificationKey, organizationId: subscription.organizationId, emailType: isTrial ? `trial_${windowDays === 0 ? "expired" : `${windowDays}_day`}` : "subscription_expiring_3_days", payload: { recipients: subscription.organization.users.map((user) => user.email), subject: title, heading: "Action needed: review your SupportMi plan", detail } },
            update: {},
          });
        }
      }
    });
  }
}

export async function processSubscriptionEmailOutbox(limit = 25) {
  const staleBefore = new Date(Date.now() - 10 * 60_000);
  await prisma.subscriptionEmailOutbox.updateMany({
    where: { status: "sending", claimedAt: { lt: staleBefore } },
    data: { status: "pending", claimedAt: null, availableAt: new Date() },
  });
  const rows = await prisma.subscriptionEmailOutbox.findMany({
    where: { status: "pending", availableAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" }, take: limit,
  });
  let sent = 0;
  for (const row of rows) {
    const claimed = await prisma.subscriptionEmailOutbox.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "sending", claimedAt: new Date(), attempts: { increment: 1 } } });
    if (!claimed.count) continue;
    const payload = row.payload as { recipients?: string[]; subject?: string; heading?: string; detail?: string };
    try {
      const recipients = (payload.recipients ?? []).filter((email) => typeof email === "string" && email.includes("@"));
      if (recipients.length) await mailService.sendSubscriptionNotification(recipients, payload.subject ?? "Subscription update", payload.heading ?? "Subscription update", payload.detail ?? "Your SupportMi subscription has changed.");
      await prisma.subscriptionEmailOutbox.update({ where: { id: row.id }, data: { status: "sent", claimedAt: null, sentAt: new Date(), lastError: null } });
      sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed";
      await prisma.subscriptionEmailOutbox.update({ where: { id: row.id }, data: { status: "pending", claimedAt: null, availableAt: new Date(Date.now() + Math.min(60, 2 ** Math.min(row.attempts + 1, 6)) * 60_000), lastError: message } });
    }
  }
  return { sent, attempted: rows.length };
}

export function startSubscriptionEmailScheduler() {
  if (task) return;
  void queueSubscriptionExpiryReminders().catch((error) => console.error("[subscription-email] expiry reminder failed", error));
  task = cron.schedule("*/2 * * * *", () => {
    void processSubscriptionEmailOutbox().catch((error) => console.error("[subscription-email] outbox processing failed", error));
    const now = new Date();
    if (now.getMinutes() < 2) void queueSubscriptionExpiryReminders().catch((error) => console.error("[subscription-email] expiry reminder failed", error));
  });
}

export function stopSubscriptionEmailScheduler() {
  task?.stop();
  task = null;
}
