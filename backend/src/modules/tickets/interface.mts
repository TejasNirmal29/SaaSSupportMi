// src/modules/ticket/interface.mts
import type { $Enums } from "@prisma/client.ts";
import { getSlaStatus } from "@/lib/ticket-settings.mts";

type TicketStatus = $Enums.TicketStatus;
type TicketPriority = $Enums.TicketPriority;
type ActorType = $Enums.ActorType;

export interface IAssignee {
  id: string;
  employeeId: string | null;
  name: string;
  email?: string;
}

export interface ITicket {
  id: string;
  ticketNo: string;
  publicId?: string | null;
  channel: $Enums.TicketChannel;
  fulfillmentType?: "INTERNAL_TEAM" | "EXTERNAL_VENDOR";
  vendorAssignments?: Array<{ id: string; isActive?: boolean }>;
  status: TicketStatus;
  priority: TicketPriority;
  source: $Enums.TicketSource;
  organizationId: string;

  customerId: string | null;
  customer: {
    id: string;
    companyName: string;
    pocName: string;
    pocPhone: string;
    pocEmail: string;
    gmapLink: string | null;
  } | null;
  secondaryPhone: string | null;

  categoryId: string | null;
  category: { id: string; name: string } | null;

  departmentId: string | null;
  department: { id: string; name: string } | null;

  branchId: string;
  branch: { id: string; name: string; code: string | null };

  subject: string;
  description: string;
  serviceLocation: string | null;
  resolution: string | null;
  proofPhotoUrls: string[];

  dueAt: Date | null;
  slaDueAt: Date | null;
  firstRespondedAt: Date | null;
  /** Derived SLA status for API consumers */
  slaStatus: "none" | "ok" | "warning" | "breached";

  requestedByUserId: string | null;
  requestedByUser: { id: string; name: string } | null;

  assigneeId: string | null;
  assignee: IAssignee | null;
  /** @deprecated API compat — mirrors assigneeId */
  technicianId: string | null;
  /** @deprecated API compat — mirrors assignee */
  technician: {
    id: string;
    employeeId: string;
    techId: string;
    fullName: string;
    email?: string;
  } | null;
  ticketAssignments: ITicketAssignment[];

  createdByUserId: string | null;
  createdByUser: { id: string; name: string } | null;

  assignedById: string | null;
  assignedBy: { id: string; name: string } | null;

  closedByActorId: string | null;
  closedByActorType: ActorType | null;

  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
}

export interface ITicketAssignment {
  id: string;
  ticketId: string;
  assigneeId: string;
  assignee: IAssignee;
  /** @deprecated API compat — mirrors assigneeId */
  technicianId: string;
  /** @deprecated API compat — mirrors assignee */
  technician: {
    id: string;
    employeeId: string;
    techId: string;
    fullName: string;
    email?: string;
  };
  assignedById: string | null;
  assignedBy: { id: string; name: string } | null;
  assignedAt: Date;
}

export interface ITicketStatusHistory {
  id: string;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus;
  actorId: string;
  actorName: string;
  actorType: ActorType;
  note: string | null;
  changedAt: Date;
}

export interface ITicketRepository {
  create(data: CreateTicketData): Promise<ITicket>;
  findById(id: string): Promise<ITicket | null>;
  findAll(filters: TicketFilters): Promise<PaginatedTickets>;
  update(id: string, data: UpdateTicketData): Promise<ITicket>;
  delete(id: string, userId: string, reason?: string): Promise<void>;
  restore(id: string, userId: string): Promise<ITicket>;
  countAll(): Promise<number>;
  addStatusHistory(data: AddStatusHistoryData): Promise<void>;
  getStatusHistory(ticketId: string): Promise<ITicketStatusHistory[]>;
}

export interface CreateTicketData {
  ticketNo: string;
  organizationId: string;
  channel: $Enums.TicketChannel;
  subject: string;
  description: string;
  customerId?: string | null;
  requestedByUserId?: string | null;
  categoryId?: string | null;
  departmentId?: string | null;
  branchId: string;
  secondaryPhone?: string | null;
  priority: TicketPriority;
  dueAt?: Date | null;
  serviceLocation?: string | null;
  assigneeId?: string | null;
  assignedById?: string | null;
  createdByUserId?: string | null;
  source: $Enums.TicketSource;
  slaDueAt?: Date | null;
}

export interface UpdateTicketData {
  status?: TicketStatus;
  priority?: TicketPriority;
  subject?: string;
  description?: string;
  categoryId?: string | null;
  departmentId?: string | null;
  branchId?: string;
  dueAt?: Date | null;
  serviceLocation?: string | null;
  secondaryPhone?: string | null;
  assigneeId?: string | null;
  assignedById?: string | null;
  closedByActorId?: string | null;
  closedByActorType?: ActorType | null;
  resolution?: string | null;
  proofPhotoUrls?: string[];
  closedAt?: Date | null;
  slaDueAt?: Date | null;
  firstRespondedAt?: Date | null;
  deletedAt?: Date | null;
  deletedByUserId?: string | null;
  deleteReason?: string | null;
  restoredAt?: Date | null;
  restoredByUserId?: string | null;
}

export interface AddStatusHistoryData {
  ticketId: string;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus;
  actorId: string;
  actorName: string;
  actorType: ActorType;
  note?: string | null;
}

/** Quick list filters — mirrors CRMMI ticket list presets */
export type TicketListPreset = "my_open" | "unassigned" | "overdue";

export interface TicketFilters {
  page: number;
  limit: number;
  organizationId: string;
  /** RBAC visibility scope (AND-ed with other filters) */
  accessWhere?: import("@prisma/client.ts").Prisma.TicketWhereInput;
  status?: TicketStatus;
  priority?: TicketPriority;
  channel?: $Enums.TicketChannel;
  fulfillmentType?: "INTERNAL_TEAM" | "EXTERNAL_VENDOR";
  vendorId?: string;
  vendorWorkStatus?: string;
  approvalStatus?: string;
  pendingClosureValidation?: boolean;
  /** Filter by agent/assignee user id (API param still technicianId) */
  technicianId?: string;
  categoryId?: string;
  departmentId?: string;
  branchId?: string;
  customerId?: string;
  search?: string;
  fromDate?: Date;
  toDate?: Date;
  /** When true, only tickets past slaDueAt that are not CLOSED */
  overdue?: boolean;
  /** CRMMI-style queue preset (my_open / unassigned / overdue) */
  preset?: TicketListPreset;
  /** Actor user id — used by my_open (assigned to or created by me) */
  actorUserId?: string;
}

export interface PaginatedTickets {
  data: ITicket[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export function mapAssigneeToTechnicianCompat(
  assignee: IAssignee | null | undefined,
): {
  id: string;
  employeeId: string;
  /** @deprecated Use employeeId */
  techId: string;
  fullName: string;
  email?: string;
} | null {
  if (!assignee) return null;
  const employeeId = assignee.employeeId ?? "";
  return {
    id: assignee.id,
    employeeId,
    techId: employeeId,
    fullName: assignee.name,
    ...(assignee.email !== undefined ? { email: assignee.email } : {}),
  };
}

export function mapTicketRowToApi<T extends Record<string, unknown>>(row: T): ITicket {
  const assignee = row.assignee as IAssignee | null | undefined;
  const technician = mapAssigneeToTechnicianCompat(assignee);
  const assignments = (row.ticketAssignments as any[] | undefined)?.map((a) => ({
    ...a,
    technicianId: a.assigneeId,
    technician: mapAssigneeToTechnicianCompat(a.assignee),
  }));

  const status = row.status as string;
  const slaDueAt = (row.slaDueAt as Date | null | undefined) ?? null;
  const firstRespondedAt =
    (row.firstRespondedAt as Date | null | undefined) ?? null;

  return {
    ...(row as unknown as ITicket),
    technicianId: (row.assigneeId as string | null) ?? null,
    technician,
    ticketAssignments: assignments ?? [],
    slaDueAt,
    firstRespondedAt,
    slaStatus: getSlaStatus({ status, slaDueAt }),
  };
}
