// src/modules/reminder/repository.mts

import { prisma } from "@/lib/prisma.mts";
import { TicketStatus } from "@prisma/client.ts";
import type {
  IReminder,
  PaginatedReminders,
  ReminderFilters,
} from "./interface.mts";
import { excludeDeleted } from "@/lib/soft-delete.mts";
import { getSlaStatus } from "@/lib/ticket-settings.mts";

function assigneeTicketFilter(assigneeId: string) {
  return {
    OR: [
      { assigneeId },
      { ticketAssignments: { some: { assigneeId } } },
    ],
  };
}

class ReminderRepository {
  /**
   * SLA-at-risk tickets: slaDueAt within the role threshold window (or already past),
   * excluding soft-deleted and CLOSED tickets.
   */
  async findOpenTickets(filters: ReminderFilters): Promise<PaginatedReminders> {
    const page = Math.max(1, filters.page);
    const limit = Math.max(1, filters.limit);
    const skip = (page - 1) * limit;
    // Tickets whose SLA is due within thresholdMs from now (or already overdue)
    const slaHorizon = new Date(Date.now() + filters.thresholdMs);

    const where = {
      organizationId: filters.organizationId,
      ...excludeDeleted(),
      status: { notIn: [TicketStatus.CLOSED] },
      slaDueAt: { not: null, lte: slaHorizon },
      ...(filters.technicianId
        ? assigneeTicketFilter(filters.technicianId)
        : {}),
      ...(filters.search
        ? {
            OR: [
              {
                ticketNo: {
                  contains: filters.search,
                  mode: "insensitive" as const,
                },
              },
              {
                customer: {
                  companyName: {
                    contains: filters.search,
                    mode: "insensitive" as const,
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] = await prisma.$transaction([
      prisma.ticket.findMany({
        where,
        orderBy: { slaDueAt: "asc" },
        skip,
        take: limit,
        select: {
          id: true,
          ticketNo: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
          slaDueAt: true,
          assigneeId: true,
          customer: { select: { id: true, companyName: true } },
        },
      }),
      prisma.ticket.count({ where }),
    ]);

    const now = Date.now();

    const data: IReminder[] = rows.map((t) => ({
      id: t.id,
      ticketNo: t.ticketNo,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      createdAt: t.createdAt,
      slaDueAt: t.slaDueAt,
      slaStatus: getSlaStatus(t),
      hoursOpen: Math.floor((now - t.createdAt.getTime()) / 3_600_000),
      technicianId: t.assigneeId,
      customerId: t.customer?.id ?? null,
      companyName: t.customer?.companyName ?? null,
    }));

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async countOpenTickets(
    filters: Omit<ReminderFilters, "page" | "limit">,
  ): Promise<number> {
    const slaHorizon = new Date(Date.now() + filters.thresholdMs);
    return prisma.ticket.count({
      where: {
        organizationId: filters.organizationId,
        ...excludeDeleted(),
        status: { notIn: [TicketStatus.CLOSED] },
        slaDueAt: { not: null, lte: slaHorizon },
        ...(filters.technicianId
          ? assigneeTicketFilter(filters.technicianId)
          : {}),
      },
    });
  }
}

export default new ReminderRepository();
