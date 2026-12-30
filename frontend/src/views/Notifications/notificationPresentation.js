import Constants from "@constants";
import { hasPermission, P } from "@helpers/permissions";

export const notificationKinds = {
  TICKET_CREATED: ["New ticket", "new"],
  TICKET_CLOSED: ["Closed", "success"],
  TICKET_REOPENED: ["Reopened", "new"],
  TICKET_STATUS_CHANGED: ["Status change", "update"],
  TICKET_COMMENT: ["Public comment", "update"],
  TICKET_INTERNAL_COMMENT: ["Internal note", "update"],
  USER_ASSIGNED: ["Assigned", "assigned"],
  USER_UNASSIGNED: ["Removed", "update"],
  TECHNICIAN_ASSIGNED: ["Assigned", "assigned"],
  SLA_REMINDER: ["SLA reminder", "warning"],
  TICKET_ESCALATION: ["Escalation", "warning"],
  VENDOR_APPROVAL_REQUESTED: ["Approval requested", "warning"],
  VENDOR_APPROVAL_DECIDED: ["Approval decision", "update"],
  VENDOR_ASSIGNED: ["Vendor assigned", "assigned"],
  VENDOR_STATUS_UPDATED: ["Vendor update", "update"],
  VENDOR_COMPLETION_SUBMITTED: ["Completion review", "warning"],
  VENDOR_COMPLETION_REJECTED: ["Completion rejected", "warning"],
  SUBSCRIPTION_EXPIRING: ["Subscription", "warning"],
  BILLING_DUPLICATE_CHARGE: ["Billing risk", "warning"],
  ENTERPRISE_QUOTE_REQUEST: ["Enterprise quote", "new"],
};

export function notificationPath(user, item) {
  if (!user || !item) return null;
  if (item.entityType === "Ticket" && item.entityId && hasPermission(user, P.TICKETS_READ)) {
    const base = user.role === "ORG_ADMIN" ? "/super-admin/tickets" :
      user.role === "EMPLOYEE" ? Constants.Paths.AGENT_TICKETS : null;
    return base ? `${base}/${encodeURIComponent(item.entityId)}` : null;
  }
  if (item.type === "SUBSCRIPTION_EXPIRING" && user.role === "ORG_ADMIN") return "/super-admin/billing";
  if (item.type === "ENTERPRISE_QUOTE_REQUEST" && user.role === "PLATFORM_SUPER_ADMIN")
    return Constants.Paths.PLATFORM_PLANS;
  if (item.type === "BILLING_DUPLICATE_CHARGE" && user.role === "PLATFORM_SUPER_ADMIN" && item.entityId)
    return `${Constants.Paths.PLATFORM_ORG_DETAIL}/${encodeURIComponent(item.entityId)}`;
  return null;
}
