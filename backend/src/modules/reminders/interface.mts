// src/modules/reminder/interface.mts

export const REMINDER_THRESHOLD = {
  SUPER_ADMIN: 24 * 60 * 60 * 1000, // 24 hours in ms
  TECHNICIAN: 4 * 60 * 60 * 1000,   //  4 hours in ms
} as const;

export interface IReminder {
  id: string;
  ticketNo: string;
  subject: string;
  status: string;
  priority: string;
  createdAt: Date;
  slaDueAt: Date | null;
  slaStatus: "none" | "ok" | "warning" | "breached";
  hoursOpen: number;
  technicianId: string | null;
  customerId: string | null;
  companyName: string | null;
}

export interface PaginatedReminders {
  data: IReminder[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface ReminderFilters {
  page: number;
  limit: number;
  search?: string;
  organizationId: string;
  /** If provided, only return tickets assigned to this technician */
  technicianId?: string;
  /** SLA horizon in ms — tickets due within this window are surfaced */
  thresholdMs: number;
}
