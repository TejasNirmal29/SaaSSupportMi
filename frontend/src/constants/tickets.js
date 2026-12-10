/** Ticket list / filter constants — aligned with CRMMI structure. */

export const TICKET_STATUS = {
  OPEN: { color: "blue", text: "Open", label: "Open" },
  IN_PROGRESS: { color: "cyan", text: "In Progress", label: "In Progress" },
  PENDING: { color: "orange", text: "Pending", label: "Pending" },
  CLOSED: { color: "default", text: "Closed", label: "Closed" },
};

export const TICKET_PRIORITY = {
  LOW: { color: "default", label: "Low" },
  MEDIUM: { color: "blue", label: "Medium" },
  HIGH: { color: "orange", label: "High" },
  URGENT: { color: "red", label: "Urgent" },
};

export const TICKET_CHANNEL = {
  EXTERNAL: {
    label: "Customer",
    shortLabel: "Customer",
    color: "blue",
    hint: "External ticket for a customer",
  },
  INTERNAL: {
    label: "Internal",
    shortLabel: "Internal",
    color: "geekblue",
    hint: "Internal staff request",
  },
};

export const TICKET_CHANNEL_OPTIONS = [
  { label: "Customer", value: "EXTERNAL" },
  { label: "Internal", value: "INTERNAL" },
];

export const CHANNEL_FILTER_OPTIONS = [
  ...Object.entries(TICKET_CHANNEL).map(([value, cfg]) => ({
    label: cfg.label,
    value,
  })),
  { label: "Vendor", value: "VENDOR" },
];

export const TICKET_SOURCE_OPTIONS = [
  { label: "Web", value: "WEB" },
  { label: "Phone", value: "PHONE" },
  { label: "Email", value: "EMAIL" },
  { label: "WhatsApp", value: "WHATSAPP" },
  { label: "Chat", value: "CHAT" },
  { label: "Portal", value: "PORTAL" },
  { label: "Tech App", value: "TECH_APP" },
  { label: "Internal", value: "INTERNAL" },
];

export const STATUS_FILTER_OPTIONS = Object.entries(TICKET_STATUS).map(
  ([value, cfg]) => ({ label: cfg.text, value }),
);

export const PRIORITY_FILTER_OPTIONS = Object.entries(TICKET_PRIORITY).map(
  ([value, cfg]) => ({ label: cfg.label, value }),
);

/** Queue chips on the ticket list (CRMMI parity). */
export const TICKET_LIST_PRESETS = [
  { label: "All", value: undefined },
  { label: "My open", value: "my_open" },
  { label: "Unassigned", value: "unassigned" },
  { label: "SLA breached", value: "overdue" },
];
