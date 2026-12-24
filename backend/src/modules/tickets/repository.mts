// src/modules/ticket/repository.mts
import { prisma } from "@/lib/prisma.mts";
import { Prisma } from "@prisma/client.ts";
import type {
  ITicketRepository,
  ITicket,
  ITicketStatusHistory,
  CreateTicketData,
  UpdateTicketData,
  AddStatusHistoryData,
  TicketFilters,
  PaginatedTickets,
} from "./interface.mts";
import { mapTicketRowToApi } from "./interface.mts";
import {
  excludeDeleted,
  softDeleteData,
  restoreData,
} from "@/lib/soft-delete.mts";
import { buildTicketWhere } from "./ticket-filters.mts";

const assigneeSelect = {
  id: true,
  employeeId: true,
  name: true,
  email: true,
} as const;

export const ticketInclude = {
  customer: {
    select: {
      id: true,
      companyName: true,
      pocName: true,
      pocPhone: true,
      pocEmail: true,
      gmapLink: true,
    },
  },
  category: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true, code: true } },
  requestedByUser: { select: { id: true, name: true } },
  assignee: { select: assigneeSelect },
  ticketAssignments: {
    select: {
      id: true,
      ticketId: true,
      assigneeId: true,
      assignedById: true,
      assignedAt: true,
      assignee: { select: assigneeSelect },
      assignedBy: { select: { id: true, name: true } },
    },
  },
  vendorAssignments: {
    where: { isActive: true },
    select: { id: true, isActive: true },
  },
  createdByUser: { select: { id: true, name: true } },
  assignedBy: { select: { id: true, name: true } },
} satisfies Prisma.TicketInclude;

export const ticketListSelect = {
  id: true,
  ticketNo: true,
  publicId: true,
  channel: true,
  fulfillmentType: true,
  status: true,
  priority: true,
  source: true,
  subject: true,
  serviceLocation: true,
  createdAt: true,
  assigneeId: true,
  organizationId: true,
  departmentId: true,
  branchId: true,
  dueAt: true,
  slaDueAt: true,
  firstRespondedAt: true,
  customer: {
    select: {
      id: true,
      companyName: true,
      pocName: true,
      pocPhone: true,
      gmapLink: true,
    },
  },
  category: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  createdByUser: { select: { id: true, name: true } },
  requestedByUser: { select: { id: true, name: true } },
  assignee: { select: { id: true, employeeId: true, name: true } },
  ticketAssignments: {
    select: {
      id: true,
      ticketId: true,
      assigneeId: true,
      assignedById: true,
      assignedAt: true,
      assignee: { select: assigneeSelect },
      assignedBy: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.TicketSelect;

export const ticketExportSelect = {
  ticketNo: true,
  channel: true,
  status: true,
  priority: true,
  source: true,
  secondaryPhone: true,
  subject: true,
  description: true,
  serviceLocation: true,
  resolution: true,
  dueAt: true,
  proofPhotoUrls: true,
  createdAt: true,
  updatedAt: true,
  closedAt: true,
  customer: {
    select: { companyName: true, pocPhone: true, pocEmail: true },
  },
  category: { select: { name: true } },
  department: { select: { name: true } },
  assignee: { select: { name: true } },
  ticketAssignments: {
    select: {
      assignee: { select: { name: true } },
    },
  },
  createdByUser: { select: { name: true } },
} satisfies Prisma.TicketSelect;

export const EXPORT_MAX_ROWS = 10_000;

class TicketRepository implements ITicketRepository {
  readonly include = ticketInclude;

  async countAll(): Promise<number> {
    return prisma.ticket.count({ where: excludeDeleted() });
  }

  async findAll(filters: TicketFilters): Promise<PaginatedTickets> {
    const page = filters.page > 0 ? filters.page : 1;
    const limit = filters.limit > 0 ? filters.limit : 10;
    const skip = (page - 1) * limit;

    const where = buildTicketWhere(filters);

    const [data, total] = await prisma.$transaction([
      prisma.ticket.findMany({
        where,
        select: ticketListSelect,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.ticket.count({ where }),
    ]);

    return {
      data: data.map((row) => mapTicketRowToApi(row)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string): Promise<ITicket | null> {
    const row = await prisma.ticket.findFirst({
      where: { id, ...excludeDeleted() },
      include: ticketInclude,
    });
    return row ? mapTicketRowToApi(row) : null;
  }

  async findByIdIncludingDeleted(id: string): Promise<ITicket | null> {
    const row = await prisma.ticket.findUnique({
      where: { id },
      include: ticketInclude,
    });
    return row ? mapTicketRowToApi(row) : null;
  }

  async create(data: CreateTicketData): Promise<ITicket> {
    const row = await prisma.ticket.create({
      data,
      include: ticketInclude,
    });
    return mapTicketRowToApi(row);
  }

  async update(id: string, data: UpdateTicketData): Promise<ITicket> {
    const row = await prisma.ticket.update({
      where: { id },
      data,
      include: ticketInclude,
    });
    return mapTicketRowToApi(row);
  }

  async delete(id: string, userId: string, reason?: string): Promise<void> {
    await prisma.ticket.update({
      where: { id },
      data: softDeleteData(userId, reason),
    });
  }

  async restore(id: string, userId: string): Promise<ITicket> {
    const row = await prisma.ticket.update({
      where: { id },
      data: restoreData(userId),
      include: ticketInclude,
    });
    return mapTicketRowToApi(row);
  }

  async addStatusHistory(data: AddStatusHistoryData): Promise<void> {
    await prisma.ticketStatusHistory.create({
      data: {
        ticketId: data.ticketId,
        fromStatus: data.fromStatus ?? null,
        toStatus: data.toStatus,
        actorId: data.actorId,
        actorName: data.actorName,
        actorType: data.actorType,
        note: data.note ?? null,
      },
    });
  }

  async getStatusHistory(ticketId: string): Promise<ITicketStatusHistory[]> {
    return prisma.ticketStatusHistory.findMany({
      where: { ticketId },
      orderBy: { changedAt: "asc" },
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        actorId: true,
        actorName: true,
        actorType: true,
        changedAt: true,
        note: true,
      },
    }) as Promise<ITicketStatusHistory[]>;
  }
}

export default new TicketRepository();
