export const ACTION_COLORS = {
  VENDOR_CREATED: "green",
  VENDOR_UPDATED: "blue",
  VENDOR_DEACTIVATED: "orange",
  VENDOR_IMPORTED: "cyan",
  ADMIN_CREATED: "green",
  ADMIN_UPDATED: "blue",
  ADMIN_DELETED: "red",
  CUSTOMER_CREATED: "green",
  CUSTOMER_UPDATED: "blue",
  CUSTOMER_DELETED: "red",
  USER_CREATED: "green",
  USER_UPDATED: "blue",
  USER_DELETED: "red",
  USER_ASSIGNED: "geekblue",
  // Legacy audit action aliases
  TECHNICIAN_CREATED: "green",
  TECHNICIAN_UPDATED: "blue",
  TECHNICIAN_DELETED: "red",
  TECHNICIAN_ASSIGNED: "geekblue",
  TICKET_CREATED: "green",
  TICKET_UPDATED: "blue",
  TICKET_STATUS_CHANGED: "gold",
  TICKET_CLOSED: "default",
  TICKET_DELETED: "red",
  ORG_CREATED: "green",
  ORG_UPDATED: "blue",
  ORG_SUSPENDED: "orange",
  ORG_ACTIVATED: "green",
  PLAN_CREATED: "green",
  PLAN_UPDATED: "blue",
  PLAN_ASSIGNED: "purple",
  ROLE_CREATED: "green",
  ROLE_UPDATED: "blue",
  ROLE_DELETED: "red",
  LOGIN: "purple",
  ESCALATION_SENT: "volcano",
  TICKET_CATEGORY_CREATED: "green",
  TICKET_CATEGORY_UPDATED: "blue",
  TICKET_CATEGORY_DELETED: "red",
};

export const ENTITY_COLORS = {
  Vendor: "purple",
  User: "purple",
  Technician: "geekblue", // legacy entity type
  Ticket: "blue",
  Customer: "green",
  Organization: "magenta",
  Plan: "gold",
  OrgRole: "cyan",
  Department: "orange",
  ProductCategory: "magenta",
  IssueType: "orange",
  JobType: "lime",
  TicketCategory: "purple",
};

export const ACTOR_COLORS = {
  USER: "blue",
  CUSTOMER: "green",
};

const DETAIL_LABELS = {
  ticketNo: "Ticket Number",
  warrantyLinkStatus: "Warranty Link Status",
  customerId: "Customer ID",
  jobTypeId: "Job Type ID",
  priority: "Priority",
};

function toWords(input) {
  if (!input) return "—";
  const value = String(input)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();

  if (!value) return "—";

  return value
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function formatAction(action, entityType) {
  if (entityType === "Vendor") {
    if (action === "USER_CREATED") return "Vendor Created";
    if (action === "USER_UPDATED") return "Vendor Updated";
    if (action === "USER_DELETED") return "Vendor Deleted";
  }
  if (action === "VENDOR_DEACTIVATED") return "Vendor Deactivated";
  if (action === "VENDOR_IMPORTED") return "Vendors Imported";
  return toWords(action);
}

export function formatActorType(actorType) {
  return toWords(actorType);
}

export function formatEntityType(entityType) {
  return toWords(entityType);
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatDetailValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value
      .map((item) => {
        if (item && typeof item === "object") return JSON.stringify(item);
        return String(item);
      })
      .join(", ");
  }
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  if (typeof value === "string" && /^[A-Z0-9_]+$/.test(value)) {
    return toWords(value);
  }
  return String(value);
}

export function detailEntries(detail) {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return [];
  return Object.entries(detail).map(([key, value]) => ({
    key,
    label: DETAIL_LABELS[key] ?? toWords(key),
    value: formatDetailValue(value),
  }));
}

export function formatDetailPreview(detail, maxFields = 3) {
  const entries = detailEntries(detail);
  if (entries.length === 0) return "No additional details";

  const preview = entries
    .slice(0, maxFields)
    .map((entry) => `${entry.label}: ${entry.value}`)
    .join(" | ");

  if (entries.length <= maxFields) return preview;
  return `${preview} | +${entries.length - maxFields} more`;
}
