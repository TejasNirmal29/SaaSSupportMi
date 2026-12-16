// src/modules/ticket/ticket-filters.mts
import { Prisma, TicketStatus } from "@prisma/client.ts";
import { excludeDeleted } from "@/lib/soft-delete.mts";
import type { TicketFilters } from "./interface.mts";

const OPEN_STATUSES = [
  TicketStatus.OPEN,
  TicketStatus.IN_PROGRESS,
  TicketStatus.PENDING,
] as const;

export function assigneeFilter(assigneeId: string): Prisma.TicketWhereInput {
  return {
    OR: [{ assigneeId }, { ticketAssignments: { some: { assigneeId } } }],
  };
}

export function unassignedTicketsWhere(): Prisma.TicketWhereInput {
  return { AND: [{ assigneeId: null }, { ticketAssignments: { none: {} } }] };
}

export function buildTicketWhere(filters: TicketFilters): Prisma.TicketWhereInput {
  const whereParts: Prisma.TicketWhereInput[] = [
    { organizationId: filters.organizationId },
    excludeDeleted(),
  ];

  if (filters.accessWhere) whereParts.push(filters.accessWhere);
  if (filters.customerId) whereParts.push({ customerId: filters.customerId });

  if (filters.preset === "my_open") {
    whereParts.push({ status: { in: [...OPEN_STATUSES] } });
    if (filters.technicianId) {
      whereParts.push(assigneeFilter(filters.technicianId));
    } else if (filters.actorUserId) {
      whereParts.push({
        OR: [
          { createdByUserId: filters.actorUserId },
          { requestedByUserId: filters.actorUserId },
          assigneeFilter(filters.actorUserId),
        ],
      });
    }
  } else if (filters.preset === "unassigned") {
    whereParts.push({ status: { in: [...OPEN_STATUSES] } });
    whereParts.push(unassignedTicketsWhere());
  } else if (filters.preset === "overdue" || filters.overdue) {
    whereParts.push({
      slaDueAt: { not: null, lt: new Date() },
      status: { notIn: [TicketStatus.CLOSED] },
    });
  }

  if (filters.status) whereParts.push({ status: filters.status });
  if (filters.priority) whereParts.push({ priority: filters.priority });
  if (filters.fulfillmentType) whereParts.push({ fulfillmentType: filters.fulfillmentType as never });
  if (filters.vendorWorkStatus) whereParts.push({ vendorWorkStatus: filters.vendorWorkStatus as never });
  if (filters.approvalStatus) whereParts.push({ approvalStatus: filters.approvalStatus as never });
  if (filters.pendingClosureValidation !== undefined) {
    whereParts.push({ pendingClosureValidation: filters.pendingClosureValidation });
  }
  if (filters.vendorId) {
    whereParts.push({ vendorAssignments: { some: { vendorId: filters.vendorId, isActive: true } } });
  }
  if (filters.channel) whereParts.push({ channel: filters.channel });
  if (filters.technicianId && filters.preset !== "my_open") {
    whereParts.push(assigneeFilter(filters.technicianId));
  }
  if (filters.categoryId) whereParts.push({ categoryId: filters.categoryId });
  if (filters.departmentId) {
    whereParts.push({ departmentId: filters.departmentId });
  }
  if (filters.branchId) {
    whereParts.push({ branchId: filters.branchId });
  }
  if (filters.fromDate || filters.toDate) {
    whereParts.push({
      createdAt: {
        ...(filters.fromDate && { gte: filters.fromDate }),
        ...(filters.toDate && { lte: filters.toDate }),
      },
    });
  }
  if (filters.search) {
    whereParts.push({
      OR: [
        { ticketNo: { contains: filters.search, mode: "insensitive" } },
        { publicId: { contains: filters.search, mode: "insensitive" } },
        { subject: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
        {
          customer: {
            companyName: { contains: filters.search, mode: "insensitive" },
          },
        },
      ],
    });
  }

  return whereParts.length ? { AND: whereParts } : {};
}
