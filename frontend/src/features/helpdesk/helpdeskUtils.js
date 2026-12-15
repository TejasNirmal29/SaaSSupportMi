import {
  TICKET_LIST_PRESETS,
  TICKET_PRIORITY,
  TICKET_STATUS,
  TICKET_CHANNEL,
} from "@constants/tickets";
import { BRAND_PRIMARY as HELPDESK_BRAND } from "@config/theme/tokens";

export { HELPDESK_BRAND };
/** @deprecated use HELPDESK_BRAND */
export const BRAND = HELPDESK_BRAND ?? "#701a40";

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export const STATUS_OPTIONS = Object.entries(TICKET_STATUS).map(
  ([value, cfg]) => ({ label: cfg.label, value }),
);

export const PRIORITY_OPTIONS = Object.entries(TICKET_PRIORITY).map(
  ([value, cfg]) => ({ label: cfg.label, value }),
);

export const HELPDESK_TAB_KEYS = ["dashboard", "settings", "views", "canned"];

/** Format a byte limit without rounding a strict sub-5 MB limit up to 5 MB. */
export function formatUploadLimit(maxBytes) {
  const megabytes = Number(maxBytes) / 1_000_000;
  if (!Number.isFinite(megabytes) || megabytes <= 0) return "an unknown size";
  return `${megabytes.toLocaleString("en-US", { maximumFractionDigits: 6 })} MB`;
}

/** Human-readable summary of a saved view's filters. */
export function formatSavedViewFilters(filters = {}) {
  const parts = [];
  const preset = TICKET_LIST_PRESETS.find((p) => p.value === filters.preset);
  if (filters.preset && preset?.label) {
    parts.push(preset.label);
  } else if (filters.preset) {
    parts.push(String(filters.preset));
  }
  if (filters.status) {
    parts.push(TICKET_STATUS[filters.status]?.label ?? filters.status);
  }
  if (filters.priority) {
    parts.push(TICKET_PRIORITY[filters.priority]?.label ?? filters.priority);
  }
  if (filters.channel) {
    parts.push(TICKET_CHANNEL[filters.channel]?.label ?? filters.channel);
  }
  if (filters.fulfillmentType) {
    parts.push(
      filters.fulfillmentType === "EXTERNAL_VENDOR"
        ? "Vendor fulfillment"
        : filters.fulfillmentType === "INTERNAL_TEAM"
          ? "Internal fulfillment"
          : filters.fulfillmentType,
    );
  }
  if (filters.approvalStatus) {
    parts.push(
      filters.approvalStatus === "PENDING_APPROVAL"
        ? "Pending vendor approval"
        : `Approval: ${filters.approvalStatus.replace(/_/g, " ").toLowerCase()}`,
    );
  }
  if (filters.pendingClosureValidation) {
    parts.push("Pending closure validation");
  }
  if (filters.categoryId) {
    parts.push("Category filtered");
  }
  if (filters.overdue) {
    parts.push("SLA breached");
  }
  if (filters.search) {
    parts.push(`Search: "${filters.search}"`);
  }
  if (filters.fromDate || filters.toDate) {
    parts.push(`${filters.fromDate ?? "…"} → ${filters.toDate ?? "…"}`);
  }
  return parts.length ? parts.join(" · ") : "All tickets (no filters)";
}

/** @deprecated prefer formatSavedViewFilters */
export function formatFilters(filters = {}) {
  return formatSavedViewFilters(filters);
}

/** Build filter object from the ticket list UI state. */
export function buildTicketListFilters({
  presetFilter,
  statusFilter,
  priorityFilter,
  channelFilter,
  fulfillmentFilter,
  approvalFilter,
  pendingClosureFilter,
  categoryFilter,
  debouncedSearch,
  dateRange,
  dayjs,
}) {
  return {
    preset: presetFilter,
    status: statusFilter,
    priority: priorityFilter,
    channel: channelFilter === "VENDOR" ? undefined : channelFilter,
    fulfillmentType:
      channelFilter === "VENDOR" ? "EXTERNAL_VENDOR" : fulfillmentFilter,
    approvalStatus: approvalFilter,
    pendingClosureValidation: pendingClosureFilter,
    categoryId: categoryFilter,
    search: debouncedSearch || undefined,
    fromDate: dateRange?.[0]
      ? dayjs(dateRange[0]).format("YYYY-MM-DD")
      : undefined,
    toDate: dateRange?.[1]
      ? dayjs(dateRange[1]).format("YYYY-MM-DD")
      : undefined,
  };
}
