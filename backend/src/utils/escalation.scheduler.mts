import cron from "node-cron";
import { prisma } from "@/lib/prisma.mts";
import { NotificationType, Prisma, SuperAdminLevel } from "@prisma/client.ts";
import mailService from "@/utils/mailer.mts";
import {
  parseTicketOrgSettings,
  getEscalationHours,
  DEFAULT_ESCALATION_TECH_HOURS,
  DEFAULT_ESCALATION_ADMIN_HOURS,
} from "@/lib/ticket-settings.mts";
import { excludeDeleted } from "@/lib/soft-delete.mts";

const LOCK_KEY = 111_222_333n;
const HELPDESK_EMAIL = process.env.HELPDESK_EMAIL ?? "";
const REMINDER_SENTINEL = "[REMINDER_EMAIL_SENT]";

type NotifRow = {
  type: NotificationType;
  title: string;
  body: string;
  recipientId: string;
  entityType: string;
  entityId: string;
  organizationId: string;
};

function hoursElapsed(from: Date): number {
  return Number(((Date.now() - from.getTime()) / 3_600_000).toFixed(2));
}

async function run(): Promise<void> {
  const [{ acquired }] = await prisma.$queryRaw<[{ acquired: boolean }]>`
    SELECT pg_try_advisory_lock(${LOCK_KEY}::bigint) AS acquired
  `;
  if (!acquired) return;

  try {
    const minAgeMs = Math.min(
      DEFAULT_ESCALATION_TECH_HOURS,
      DEFAULT_ESCALATION_ADMIN_HOURS,
    ) *
      3_600_000;
    const agedBefore = new Date(Date.now() - minAgeMs);

    const tickets = await prisma.ticket.findMany({
      where: {
        status: { not: "CLOSED" },
        createdAt: { lte: agedBefore },
        ...excludeDeleted(),
      },
      take: 2000,
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        ticketNo: true,
        subject: true,
        createdAt: true,
        organizationId: true,
        assigneeId: true,
        assignee: {
          select: { id: true, name: true, email: true },
        },
        ticketAssignments: {
          select: {
            assigneeId: true,
            assignee: {
              select: { id: true, name: true, email: true },
            },
          },
        },
        customer: {
          select: { companyName: true },
        },
        organization: {
          select: {
            settings: true,
            status: true,
            plan: {
              select: {
                featureSla: true,
                featureEmailNotifications: true,
              },
            },
          },
        },
      },
    });

    if (!tickets.length) return;

    const ticketIds = tickets.map((t) => t.id);
    const orgIds = [
      ...new Set(
        tickets
          .filter(
            (t) =>
              t.organization?.status !== "SUSPENDED" &&
              t.organization?.plan?.featureSla !== false,
          )
          .map((t) => t.organizationId),
      ),
    ];

    const [sentTechNotifKeys, sentReminderEmailIds, escalatedTicketIds, adminUsers] =
      await Promise.all([
        prisma.notification
          .findMany({
            where: {
              entityId: { in: ticketIds },
              type: NotificationType.TICKET_CREATED,
              title: { not: { startsWith: REMINDER_SENTINEL } },
            },
            select: { entityId: true, recipientId: true },
          })
          .then((r) => new Set(r.map((x) => `${x.entityId}|${x.recipientId}`))),

        prisma.notification
          .findMany({
            where: {
              entityId: { in: ticketIds },
              type: NotificationType.TICKET_CREATED,
              title: { startsWith: REMINDER_SENTINEL },
            },
            select: { entityId: true },
          })
          .then((r) => new Set(r.map((x) => x.entityId))),

        prisma.ticketEscalation
          .findMany({
            where: {
              ticketId: { in: ticketIds },
              level: SuperAdminLevel.LEVEL_1,
            },
            select: { ticketId: true },
          })
          .then((r) => new Set(r.map((x) => x.ticketId))),

        prisma.user.findMany({
          where: {
            role: "ORG_ADMIN",
            isActive: true,
            organizationId: { in: orgIds },
          },
          select: { id: true, organizationId: true },
        }),
      ]);

    const adminsByOrg = new Map<string, string[]>();
    for (const admin of adminUsers) {
      if (!admin.organizationId) continue;
      const list = adminsByOrg.get(admin.organizationId) ?? [];
      list.push(admin.id);
      adminsByOrg.set(admin.organizationId, list);
    }

    const techNotifData: NotifRow[] = [];
    const emailSentinelRows: NotifRow[] = [];
    const emailTasks: Promise<void>[] = [];
    let adminEscalationCount = 0;

    for (const ticket of tickets) {
      if (
        ticket.organization?.status === "SUSPENDED" ||
        ticket.organization?.plan?.featureSla === false
      ) {
        continue;
      }
      const emailOk =
        ticket.organization?.plan?.featureEmailNotifications !== false;
      const age = hoursElapsed(ticket.createdAt);
      const settings = parseTicketOrgSettings(ticket.organization?.settings);
      const { techHours, adminHours } = getEscalationHours(settings);
      const effectiveTech =
        techHours > 0 ? techHours : DEFAULT_ESCALATION_TECH_HOURS;
      const effectiveAdmin =
        adminHours > 0 ? adminHours : DEFAULT_ESCALATION_ADMIN_HOURS;

      const assignedTechnicians = ticket.ticketAssignments.length
        ? ticket.ticketAssignments.map((assignment) => assignment.assignee)
        : ticket.assignee
          ? [ticket.assignee]
          : [];

      if (age >= effectiveTech && assignedTechnicians.length) {
        for (const technician of assignedTechnicians) {
          const key = `${ticket.id}|${technician.id}`;
          if (sentTechNotifKeys.has(key)) continue;

          techNotifData.push({
            type: NotificationType.TICKET_CREATED,
            title: `Open Ticket Reminder — ${ticket.ticketNo}`,
            body: `Ticket ${ticket.ticketNo} (${ticket.subject}) has been open for ${age}h. Please update the status.`,
            recipientId: technician.id,
            entityType: "Ticket",
            entityId: ticket.id,
            organizationId: ticket.organizationId,
          });
        }
      }

      if (
        emailOk &&
        age >= effectiveTech &&
        assignedTechnicians.length &&
        !sentReminderEmailIds.has(ticket.id)
      ) {
        const recipients = Array.from(
          new Set([
            ...assignedTechnicians.map((technician) => technician.email),
            HELPDESK_EMAIL,
          ]),
        ).filter(Boolean);

        emailTasks.push(
          mailService.sendUserReminder(recipients, {
            ticketNo: ticket.ticketNo,
            subject: ticket.subject,
            companyName: ticket.customer?.companyName ?? "—",
            technicianName: assignedTechnicians
              .map((technician) => technician.name)
              .join(", "),
            hoursElapsed: age,
          }),
        );

        emailSentinelRows.push({
          type: NotificationType.TICKET_CREATED,
          title: `${REMINDER_SENTINEL} ${ticket.ticketNo}`,
          body: `Ticket ${ticket.ticketNo} (${ticket.subject}) has been open for ${age} hours.`,
          recipientId: assignedTechnicians[0]?.id ?? "",
          entityType: "Ticket",
          entityId: ticket.id,
          organizationId: ticket.organizationId,
        });
      }

      // Admin escalation — create Notification then TicketEscalation upsert (LEVEL_1)
      if (age >= effectiveAdmin && !escalatedTicketIds.has(ticket.id)) {
        const orgAdminIds = adminsByOrg.get(ticket.organizationId) ?? [];
        if (!orgAdminIds.length) continue;

        const hoursRounded = Math.floor(age);

        await prisma.$transaction(async (tx) => {
          // Notify all org admins
          const notifs = await Promise.all(
            orgAdminIds.map((adminId) =>
              tx.notification.create({
                data: {
                  type: NotificationType.TICKET_ESCALATION,
                  title: `Escalation — ${ticket.ticketNo}`,
                  body: `Ticket ${ticket.ticketNo} (${ticket.subject}) has been open for ${age}h and needs attention.`,
                  recipientId: adminId,
                  entityType: "Ticket",
                  entityId: ticket.id,
                  organizationId: ticket.organizationId,
                },
              }),
            ),
          );

          const primaryNotif = notifs[0];
          if (!primaryNotif) return;

          await tx.ticketEscalation.upsert({
            where: {
              ticketId_level: {
                ticketId: ticket.id,
                level: SuperAdminLevel.LEVEL_1,
              },
            },
            create: {
              ticketId: ticket.id,
              level: SuperAdminLevel.LEVEL_1,
              hoursElapsed: hoursRounded,
              notificationId: primaryNotif.id,
            },
            update: {
              hoursElapsed: hoursRounded,
              notificationId: primaryNotif.id,
              sentAt: new Date(),
            },
          });
        });

        escalatedTicketIds.add(ticket.id);
        adminEscalationCount += 1;
      }
    }

    const dbOps = [
      techNotifData.length &&
        prisma.notification.createMany({
          data: techNotifData,
          skipDuplicates: true,
        }),
      emailSentinelRows.length &&
        prisma.notification.createMany({
          data: emailSentinelRows,
          skipDuplicates: true,
        }),
    ].filter(Boolean);

    if (dbOps.length) {
      await prisma.$transaction(dbOps as Prisma.PrismaPromise<unknown>[]);
      console.log(
        `[Escalation] DB — tech_notifs=${techNotifData.length}` +
          ` email_sentinels=${emailSentinelRows.length}` +
          ` admin_escalations=${adminEscalationCount}`,
      );
    } else if (adminEscalationCount > 0) {
      console.log(`[Escalation] DB — admin_escalations=${adminEscalationCount}`);
    }

    if (emailTasks.length) {
      const results = await Promise.allSettled(emailTasks);

      let succeeded = 0;
      let failed = 0;

      results.forEach((result, i) => {
        const ticketNo = emailSentinelRows[i]?.title
          .replace(REMINDER_SENTINEL, "")
          .trim();

        if (result.status === "fulfilled") {
          succeeded++;
          console.log(`[Escalation] ✅ Reminder email sent — ${ticketNo}`);
        } else {
          failed++;
          console.error(
            `[Escalation] ❌ Reminder email FAILED — ${ticketNo} |`,
            result.reason?.message ?? result.reason,
          );
        }
      });

      console.log(
        `[Escalation] Email summary — ✅ sent: ${succeeded}  ❌ failed: ${failed}`,
      );
    }
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${LOCK_KEY}::bigint)`;
  }
}

let task: cron.ScheduledTask | null = null;

export function startEscalationScheduler(): void {
  if (task) return;
  task = cron.schedule("5,35 * * * *", async () => {
    try {
      await run();
    } catch (err: any) {
      console.error("[Escalation] ❌ Unhandled error:", err.message);
    }
  });
  console.log(
    "[Escalation] Scheduler started — runs at :05 and :35 every hour.",
  );
}

export function stopEscalationScheduler(): void {
  task?.stop();
  task = null;
  console.log("[Escalation] Scheduler stopped.");
}
