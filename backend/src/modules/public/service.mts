import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import type { TrackTicketQueryDtoType } from "./dto.mts";

const NOT_FOUND = "Ticket not found";

export type PublicTicketTrackResult = {
  ticketNo: string;
  status: string;
  priority: string;
  subject: string;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  organizationName: string;
  description: string;
  comments: Array<{
    body: string;
    authorName: string | null;
    createdAt: Date;
  }>;
  timeline: Array<{
    fromStatus: string | null;
    toStatus: string;
    createdAt: Date;
  }>;
};

export async function trackTicket(
  query: TrackTicketQueryDtoType,
): Promise<PublicTicketTrackResult> {
  const org = await prisma.organization.findUnique({
    where: { slug: query.orgSlug },
    select: { id: true, name: true, status: true },
  });

  if (!org || org.status === "SUSPENDED") {
    throw new AppError(NOT_FOUND, 404);
  }

  const ticket = await prisma.ticket.findFirst({
    where: {
      organizationId: org.id,
      ticketNo: query.ticketNo,
      deletedAt: null,
    },
    select: {
      ticketNo: true,
      status: true,
      priority: true,
      subject: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      closedAt: true,
      comments: {
        where: { isInternal: false },
        orderBy: { createdAt: "asc" },
        select: { body: true, authorName: true, createdAt: true },
      },
      statusHistory: {
        orderBy: { changedAt: "asc" },
        select: {
          fromStatus: true,
          toStatus: true,
          changedAt: true,
        },
      },
    },
  });

  if (!ticket) {
    throw new AppError(NOT_FOUND, 404);
  }

  return {
    ticketNo: ticket.ticketNo,
    status: ticket.status,
    priority: ticket.priority,
    subject: ticket.subject,
    description: ticket.description,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    closedAt: ticket.closedAt,
    organizationName: org.name,
    comments: ticket.comments,
    timeline: ticket.statusHistory.map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      createdAt: h.changedAt,
    })),
  };
}
