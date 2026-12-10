import type { TicketPriority } from "@prisma/client.ts";

export type ExternalVendorSettings = {
  enabled?: boolean;
  requireBranchHeadApproval?: boolean;
  accessValidityDays?: number;
  requireEvidenceOnCompletion?: boolean;
};

export type TicketOrgSettings = {
  slaHours?: Partial<Record<TicketPriority, number>>;
  escalationTechHours?: number;
  escalationAdminHours?: number;
  externalVendor?: ExternalVendorSettings;
};

export const DEFAULT_VENDOR_ACCESS_VALIDITY_DAYS = 7;

export function parseExternalVendorSettings(settings: unknown): Required<ExternalVendorSettings> {
  const root = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
  const tickets = root.tickets && typeof root.tickets === "object" ? (root.tickets as Record<string, unknown>) : {};
  const ev = tickets.externalVendor && typeof tickets.externalVendor === "object"
    ? (tickets.externalVendor as Record<string, unknown>)
    : {};
  const days = typeof ev.accessValidityDays === "number" && ev.accessValidityDays >= 1 && ev.accessValidityDays <= 90
    ? Math.floor(ev.accessValidityDays)
    : DEFAULT_VENDOR_ACCESS_VALIDITY_DAYS;
  return {
    enabled: ev.enabled === true,
    requireBranchHeadApproval: ev.requireBranchHeadApproval === true,
    accessValidityDays: days,
    requireEvidenceOnCompletion: ev.requireEvidenceOnCompletion === true,
  };
}

const DEFAULT_SLA_HOURS: Record<TicketPriority, number> = {
  LOW: 72,
  MEDIUM: 24,
  HIGH: 8,
  URGENT: 4,
};

export const DEFAULT_ESCALATION_TECH_HOURS = 4;
export const DEFAULT_ESCALATION_ADMIN_HOURS = 24;

export function parseTicketOrgSettings(settings: unknown): TicketOrgSettings {
  if (!settings || typeof settings !== "object") return {};
  const root = settings as Record<string, unknown>;
  const tickets = root.tickets;
  if (!tickets || typeof tickets !== "object") return {};
  return tickets as TicketOrgSettings;
}

export function getSlaHoursForPriority(
  priority: TicketPriority,
  settings: TicketOrgSettings,
): number {
  const configured = settings.slaHours?.[priority];
  if (typeof configured === "number" && configured > 0) return configured;
  return DEFAULT_SLA_HOURS[priority] ?? DEFAULT_SLA_HOURS.MEDIUM;
}

export function computeSlaDueAt(
  priority: TicketPriority,
  settings: TicketOrgSettings,
  from: Date = new Date(),
): Date {
  const hours = getSlaHoursForPriority(priority, settings);
  return new Date(from.getTime() + hours * 3_600_000);
}

export function getEscalationHours(settings: TicketOrgSettings): {
  techHours: number;
  adminHours: number;
} {
  return {
    techHours:
      typeof settings.escalationTechHours === "number" &&
      settings.escalationTechHours > 0
        ? settings.escalationTechHours
        : DEFAULT_ESCALATION_TECH_HOURS,
    adminHours:
      typeof settings.escalationAdminHours === "number" &&
      settings.escalationAdminHours > 0
        ? settings.escalationAdminHours
        : DEFAULT_ESCALATION_ADMIN_HOURS,
  };
}

export type SlaStatus = "none" | "ok" | "warning" | "breached";

export function getSlaStatus(
  ticket: {
    status: string;
    slaDueAt: Date | string | null;
  },
  now: Date = new Date(),
): SlaStatus {
  if (ticket.status === "CLOSED" || !ticket.slaDueAt) return "none";
  const due = new Date(ticket.slaDueAt);
  if (due.getTime() <= now.getTime()) return "breached";
  const msLeft = due.getTime() - now.getTime();
  if (msLeft <= 2 * 3_600_000) return "warning";
  return "ok";
}

/** Merged settings with defaults filled for API responses */
export function resolveTicketSettingsWithDefaults(
  settings: TicketOrgSettings,
): Required<TicketOrgSettings> & {
  slaHours: Record<TicketPriority, number>;
} {
  return {
    slaHours: {
      LOW: getSlaHoursForPriority("LOW", settings),
      MEDIUM: getSlaHoursForPriority("MEDIUM", settings),
      HIGH: getSlaHoursForPriority("HIGH", settings),
      URGENT: getSlaHoursForPriority("URGENT", settings),
    },
    escalationTechHours: getEscalationHours(settings).techHours,
    escalationAdminHours: getEscalationHours(settings).adminHours,
    externalVendor: parseExternalVendorSettings({ tickets: settings }),
  };
}
