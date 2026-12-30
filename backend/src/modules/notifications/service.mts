import type { Prisma, Role, TicketVisibility } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { buildTicketAccessWhere, getActorBranchIds, resolveTicketVisibility, ticketMatchesVisibility } from "@/lib/ticketAccess.mts";
import { P, hasPermission, resolvePermissionsFromOrgRole } from "@/lib/permissions.mts";
import { enqueueTicketEmail } from "@/utils/ticketEmail.outbox.mts";
import { buildVendorLifecycleEmail } from "@/utils/vendorMailer.mts";
import { ticketTrackUrl } from "@/utils/mailer.mts";

type Db = Prisma.TransactionClient;
type Event = "created" | "assigned" | "unassigned" | "status" | "closed" | "reopened" |
  "comment" | "internalComment" | "reminder" | "escalation" | "vendorApproval" | "vendorCompletion" |
  "vendorAssigned" | "vendorDecision" | "vendorStatus" | "vendorReview";
type TicketScope = {
  organizationId: string; createdByUserId: string | null; requestedByUserId: string | null;
  assigneeId: string | null; departmentId: string | null; branchId: string | null;
  ticketAssignments: { assigneeId: string }[];
};

function can(actor: JWTPayload, permission: Parameters<typeof hasPermission>[1]) {
  return (actor.role === "ORG_ADMIN" && (actor.isSystemAdmin || actor.orgRoleSlug === "org-owner")) ||
    hasPermission(actor.permissions, permission);
}

// Internal notes are limited to users who can both update and comment on tickets.
export function canReadInternalNotes(actor: JWTPayload) {
  return can(actor, P.TICKETS_UPDATE) && can(actor, P.TICKETS_COMMENT);
}

export function ticketPortalPath(role: string, id: string) {
  return `${role === "ORG_ADMIN" ? "/super-admin/tickets" : "/agent/tickets"}/${encodeURIComponent(id)}`;
}

export function canReceiveTicketNotification(ticket: TicketScope, actor: JWTPayload, extras: {
  departmentId: string | null; branchIds: string[];
}) {
  return actor.organizationId === ticket.organizationId &&
    can(actor, P.TICKETS_READ) &&
    ticketMatchesVisibility(ticket, actor, extras);
}

// Called in the same transaction as the domain change. Event IDs come from the
// persisted history, comment, approval or submission, so retries are idempotent.
export async function notifyTicketEvent(db: Db, input: {
  ticketId: string; organizationId: string; event: Event; eventId: string;
  actorId?: string | null; userIds?: string[]; excludeIds?: string[]; status?: string;
  customerEmail?: boolean; message?: string;
}) {
  const ticket = await db.ticket.findFirst({
    where: { id: input.ticketId, organizationId: input.organizationId, deletedAt: null },
    select: { id: true, ticketNo: true, publicId: true, subject: true, organizationId: true, customerId: true,
      channel: true, organization: { select: { slug: true, plan: { select: { featureEmailNotifications: true } } } },
      createdByUserId: true, requestedByUserId: true, assigneeId: true, departmentId: true,
      branchId: true, branch: { select: { managerId: true } },
      ticketAssignments: { select: { assigneeId: true } } },
  });
  if (!ticket) return [];
  const emailEnabled = ticket.organization.plan?.featureEmailNotifications === true;
  const queueMail = async (email: string, key: string, title: string, message: string, tracking = false) => {
    const url = tracking ? ticketTrackUrl(ticket.organization.slug, ticket.ticketNo, ticket.publicId) : null;
    const mail = buildVendorLifecycleEmail({ subject: `SupportMi · ${title} · ${ticket.ticketNo}`,
      title, message: message + (tracking && ticket.publicId ? `\n\nPublic Ticket ID: ${ticket.publicId}` : ""),
      ...(url ? { actionUrl: url, actionLabel: "Track ticket" } : {}) });
    await enqueueTicketEmail({ organizationId: input.organizationId, ticketId: ticket.id,
      dedupeKey: key, emailType: "TICKET_EVENT", recipientEmail: email, subject: mail.subject, htmlBody: mail.html }, db);
  };
  if (emailEnabled && input.customerEmail && ticket.channel === "EXTERNAL" && ticket.customerId) {
    const customer = await db.customer.findFirst({ where: { id: ticket.customerId, organizationId: input.organizationId, isActive: true },
      select: { pocEmail: true } });
    if (customer?.pocEmail) {
      const labels: Partial<Record<Event, string>> = { created: "Ticket created", assigned: "Ticket assignment updated",
        unassigned: "Ticket assignment updated", status: "Ticket status changed", closed: "Ticket closed",
        reopened: "Ticket reopened", comment: "New public reply" };
      const title = labels[input.event];
      if (title) await queueMail(customer.pocEmail, `customer:${input.event}:${input.eventId}`, title,
        `Ticket ${ticket.ticketNo} — ${ticket.subject}${input.status ? ` · ${input.status}` : ""}${input.message ? `\n\n${input.message}` : ""}`, true);
    }
  }
  const users = await db.user.findMany({
    where: { organizationId: input.organizationId, isActive: true,
      role: { in: ["ORG_ADMIN", "EMPLOYEE"] } },
    select: { id: true, name: true, email: true, role: true, isSystemAdmin: true, departmentId: true,
      branchId: true, branch: { select: { organizationId: true, isActive: true } },
      branchMemberships: { where: { branch: { organizationId: input.organizationId, isActive: true } }, select: { branchId: true } },
    orgRole: { select: { id: true, name: true, slug: true, portalAccess: true, permissions: true, ticketVisibility: true } } },
  });
  const assigned = new Set(ticket.ticketAssignments.map((a) => a.assigneeId));
  if (ticket.assigneeId) assigned.add(ticket.assigneeId);
  const explicit = new Set(input.userIds ?? []);
  const requester = new Set([ticket.createdByUserId, ticket.requestedByUserId].filter(Boolean));
  const details: Record<Event, { type: Prisma.NotificationCreateManyInput["type"]; title: string }> = {
    created: { type: "TICKET_CREATED", title: "New ticket" },
    assigned: { type: "USER_ASSIGNED", title: "Ticket assigned to you" },
    unassigned: { type: "USER_UNASSIGNED", title: "Ticket assignment removed" },
    status: { type: "TICKET_STATUS_CHANGED", title: "Ticket status changed" },
    closed: { type: "TICKET_CLOSED", title: "Ticket closed" },
    reopened: { type: "TICKET_REOPENED", title: "Ticket reopened" },
    comment: { type: "TICKET_COMMENT", title: "New public comment" },
    internalComment: { type: "TICKET_INTERNAL_COMMENT", title: "New internal note" },
    reminder: { type: "SLA_REMINDER", title: "Open ticket reminder" },
    escalation: { type: "TICKET_ESCALATION", title: "Ticket escalation" },
    vendorApproval: { type: "VENDOR_APPROVAL_REQUESTED", title: "Vendor approval requested" },
    vendorCompletion: { type: "VENDOR_COMPLETION_SUBMITTED", title: "Vendor completion submitted" },
    vendorAssigned: { type: "VENDOR_ASSIGNED", title: "External vendor assigned" },
    vendorDecision: { type: "VENDOR_APPROVAL_DECIDED", title: "Vendor approval decision" },
    vendorStatus: { type: "VENDOR_STATUS_UPDATED", title: "Vendor work status updated" },
    vendorReview: { type: "VENDOR_COMPLETION_REJECTED", title: "Vendor completion needs attention" },
  };
  const rows: Prisma.NotificationCreateManyInput[] = [];
  for (const user of users) {
    if (user.orgRole?.portalAccess === false) continue;
    if ((user.id === input.actorId && input.event !== "vendorApproval") || input.excludeIds?.includes(user.id)) continue;
    const snapshot = resolvePermissionsFromOrgRole(user.orgRole, user.role, user.isSystemAdmin);
    const actor: JWTPayload = {
      id: user.id, name: user.name, role: user.role as Role, isSystemAdmin: user.isSystemAdmin,
      superAdminLevel: null, tokenVersion: 0, organizationId: input.organizationId,
      planCode: null, features: null, ...snapshot,
    };
    const branchIds = [...new Set([...user.branchMemberships.map((b) => b.branchId),
      ...(user.branch?.isActive && user.branch.organizationId === input.organizationId && user.branchId ? [user.branchId] : [])])];
    const head = ticket.branch?.managerId === user.id;
    const admin = user.role === "ORG_ADMIN";
    const assignee = assigned.has(user.id);
    const coordinator = can(actor, P.TICKETS_ASSIGN);
    const selected = {
      created: admin || coordinator || assignee || requester.has(user.id),
      assigned: explicit.has(user.id), unassigned: explicit.has(user.id),
      status: admin || assignee || requester.has(user.id),
      closed: admin || assignee || requester.has(user.id) || head,
      reopened: admin || assignee || requester.has(user.id) || head,
      comment: assignee || requester.has(user.id),
      internalComment: canReadInternalNotes(actor) && (assignee || coordinator),
      reminder: assignee, escalation: admin || head || can(actor, P.TICKETS_ESCALATE),
      vendorApproval: head && can(actor, P.TICKETS_APPROVE_VENDOR),
      vendorCompletion: head || requester.has(user.id),
      vendorAssigned: assignee || requester.has(user.id) || head,
      vendorDecision: assignee || requester.has(user.id) || admin || explicit.has(user.id),
      vendorStatus: assignee || requester.has(user.id) || head,
      vendorReview: assignee || requester.has(user.id),
    }[input.event];
    if (!selected) continue;
    // Removed users may have lost ticket access. Send only a generic notice.
    const removed = input.event === "unassigned";
    const extras = { departmentId: user.departmentId, branchIds };
    if (removed) {
      if (!can(actor, P.TICKETS_READ) ||
          (resolveTicketVisibility(actor) === "BRANCH" && !branchIds.includes(ticket.branchId ?? ""))) continue;
    } else if (!canReceiveTicketNotification(ticket, actor, extras)) continue;
    const info = details[input.event];
    if (emailEnabled && (input.event === "assigned" || input.event === "unassigned") && user.email) {
      await queueMail(user.email, `user:${input.event}:${input.eventId}:${user.id}`, info.title,
        removed ? "You have been removed from a ticket." : `Ticket ${ticket.ticketNo} — ${ticket.subject}`);
    }
    rows.push({
      type: info.type, title: info.title,
      body: removed ? "You have been removed from a ticket." :
        `Ticket ${ticket.ticketNo} — ${ticket.subject}${input.status ? ` · ${input.status}` : ""}`,
      recipientId: user.id, organizationId: input.organizationId,
      entityType: removed ? null : "Ticket", entityId: removed ? null : ticket.id,
      eventKey: `${input.event}:${input.eventId}:${user.id}`,
    });
  }
  if (rows.length) await db.notification.createMany({ data: rows, skipDuplicates: true });
  return rows.map((row) => row.recipientId);
}

// Recheck current access when reading historical notifications after role,
// branch, assignment or ticket changes.
export async function notificationScope(actor: JWTPayload): Promise<Prisma.NotificationWhereInput> {
  const base = { recipientId: actor.id, organizationId: actor.organizationId ?? null,
    NOT: { title: { startsWith: "[REMINDER_EMAIL_SENT]" } } };
  if (actor.role === "PLATFORM_SUPER_ADMIN") {
    return { ...base, OR: [
      { entityType: "EnterpriseQuoteRequest" },
      { type: "BILLING_DUPLICATE_CHARGE", entityType: "OrganizationSubscriptionRisk" },
    ] };
  }
  if (!actor.organizationId) return { ...base, id: { in: [] } };
  const allowed: Prisma.NotificationWhereInput[] = [{ type: "USER_UNASSIGNED", entityType: null }];
  if (actor.role === "ORG_ADMIN") allowed.push({ type: "SUBSCRIPTION_EXPIRING", entityType: "OrganizationSubscription" });
  if (can(actor, P.TICKETS_READ)) {
    const user = await prisma.user.findFirst({ where: { id: actor.id, organizationId: actor.organizationId, isActive: true }, select: { departmentId: true } });
    const branchIds = resolveTicketVisibility(actor) === "BRANCH" ? await getActorBranchIds(actor) : [];
    const candidates = await prisma.notification.findMany({
      where: { ...base, entityType: "Ticket" }, distinct: ["entityId"], select: { entityId: true },
    });
    const tickets = await prisma.ticket.findMany({
      where: { ...buildTicketAccessWhere(actor, { departmentId: user?.departmentId, branchIds }),
        id: { in: candidates.flatMap((n) => n.entityId ? [n.entityId] : []) }, deletedAt: null },
      select: { id: true },
    });
    const ticketScope = { entityType: "Ticket", entityId: { in: tickets.map((t) => t.id) } };
    allowed.push(canReadInternalNotes(actor) ? ticketScope :
      { ...ticketScope, type: { not: "TICKET_INTERNAL_COMMENT" } });
  }
  return { ...base, OR: allowed };
}
