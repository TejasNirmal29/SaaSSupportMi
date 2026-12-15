import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import { notifyTicketEvent } from "@/modules/notifications/service.mts";
import { parseTicketOrgSettings, getEscalationHours, DEFAULT_ESCALATION_TECH_HOURS,
  DEFAULT_ESCALATION_ADMIN_HOURS } from "@/lib/ticket-settings.mts";
import { enqueueTicketEmail } from "./ticketEmail.outbox.mts";
import { buildVendorLifecycleEmail } from "./vendorMailer.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";

// Unique event keys and outbox keys also protect concurrent scheduler instances.
export async function runEscalationNotifications() {
  let cursor: string | undefined;
  for (;;) {
    const tickets = await prisma.ticket.findMany({
      where: { status: { not: "CLOSED" }, deletedAt: null },
      orderBy: { id: "asc" }, take: 200, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, ticketNo: true, subject: true, createdAt: true, organizationId: true,
        assigneeId: true, ticketAssignments: { select: { assignee: { select: { id: true, email: true } } } },
        assignee: { select: { id: true, email: true } },
        organization: { select: { status: true, settings: true,
          plan: { select: { featureSla: true, featureEmailNotifications: true } } } } },
    });
    if (!tickets.length) break;
    for (const ticket of tickets) {
      if (ticket.organization.status === "SUSPENDED" || ticket.organization.plan?.featureSla === false) continue;
      const hours = (Date.now() - ticket.createdAt.getTime()) / 3_600_000;
      const { techHours, adminHours } = getEscalationHours(parseTicketOrgSettings(ticket.organization.settings));
      const remind = hours >= (techHours > 0 ? techHours : DEFAULT_ESCALATION_TECH_HOURS);
      const escalate = hours >= (adminHours > 0 ? adminHours : DEFAULT_ESCALATION_ADMIN_HOURS);
      if (!remind && !escalate) continue;
      await prisma.$transaction(async (tx) => {
        // Retain deduplication for reminders and escalations created before event keys.
        const legacy = await tx.notification.findMany({
          where: { organizationId: ticket.organizationId, entityType: "Ticket", entityId: ticket.id },
          select: { type: true, title: true, eventKey: true, recipientId: true },
        });
        if (remind) {
          const legacyIds = new Set(legacy.filter((n) => !n.eventKey && n.title.startsWith("Open Ticket Reminder")).map((n) => n.recipientId));
          // Existing rows are respected by the stable keys used for future runs.
          const recipients = await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: ticket.organizationId,
            event: "reminder", eventId: ticket.id, excludeIds: [...legacyIds] });
          if (ticket.organization.plan?.featureEmailNotifications !== false &&
              !legacy.some((n) => n.title.startsWith("[REMINDER_EMAIL_SENT]"))) {
            const assigned = ticket.ticketAssignments.length ? ticket.ticketAssignments.map((a) => a.assignee) :
              ticket.assignee ? [ticket.assignee] : [];
            for (const user of assigned) {
              // The in-app event is only created for users who still have ticket access.
              if (!recipients.includes(user.id)) continue;
              const mail = buildVendorLifecycleEmail({ subject: `Open ticket reminder — ${ticket.ticketNo}`,
                title: "Open ticket reminder", message: `Ticket ${ticket.ticketNo} needs a status update.`,
                actionUrl: appPublicUrl("/"), actionLabel: "Open SupportMi" });
              await enqueueTicketEmail({ organizationId: ticket.organizationId, ticketId: ticket.id,
                dedupeKey: `sla-reminder:${ticket.id}:${user.id}`, emailType: "SLA_REMINDER",
                recipientEmail: user.email, subject: mail.subject, htmlBody: mail.html }, tx);
            }
          }
        }
        if (escalate && !legacy.some((n) => n.type === "TICKET_ESCALATION" && !n.eventKey)) {
          await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: ticket.organizationId,
            event: "escalation", eventId: ticket.id });
          const first = await tx.notification.findFirst({ where: { eventKey: { startsWith: `escalation:${ticket.id}:` } }, select: { id: true } });
          if (first) await tx.ticketEscalation.upsert({
            where: { ticketId_level: { ticketId: ticket.id, level: "LEVEL_1" } },
            create: { ticketId: ticket.id, level: "LEVEL_1", hoursElapsed: Math.floor(hours), notificationId: first.id },
            update: {},
          });
        }
      });
    }
    cursor = tickets[tickets.length - 1].id;
  }
}

let task: cron.ScheduledTask | null = null;
export function startEscalationScheduler() {
  if (task) return;
  task = cron.schedule("5,35 * * * *", async () => {
    try { await runEscalationNotifications(); }
    catch (error) { console.error("[Escalation] Scheduler failed", error instanceof Error ? error.message : "Unknown error"); }
  });
}
export function stopEscalationScheduler() { task?.stop(); task = null; }
