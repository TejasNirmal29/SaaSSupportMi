import { Role } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import type { CreateCommentDtoType } from "../dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { fetchAndAuthorizeTicket } from "./ticket-shared.mts";
import { canReadInternalNotes, notifyTicketEvent } from "@/modules/notifications/service.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

export async function listComments(ticketId: string, actor: JWTPayload) {
  await fetchAndAuthorizeTicket(ticketId, actor);
  return prisma.ticketComment.findMany({
    where: { ticketId, ...(canReadInternalNotes(actor) ? {} : { isInternal: false }) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      ticketId: true,
      body: true,
      isInternal: true,
      authorId: true,
      authorName: true,
      createdAt: true,
    },
  });
}

export async function createComment(
  ticketId: string,
  dto: CreateCommentDtoType,
  actor: JWTPayload,
) {
  const ticket = await fetchAndAuthorizeTicket(ticketId, actor);
  if (dto.isInternal && !canReadInternalNotes(actor)) {
    throw new AppError("You do not have permission to add internal notes", 403);
  }

  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.ticketComment.create({
      data: {
        ticketId,
        body: dto.body,
        isInternal: dto.isInternal ?? false,
        authorId: actor.id,
        authorName: actor.name,
      },
    });

    if (
      !(dto.isInternal ?? false) &&
      !ticket.firstRespondedAt &&
      (actor.role === Role.ORG_ADMIN || actor.role === Role.EMPLOYEE)
    ) {
      await tx.ticket.update({
        where: { id: ticketId },
        data: { firstRespondedAt: new Date() },
      });
    }

    await notifyTicketEvent(tx, { ticketId, organizationId: ticket.organizationId,
      event: created.isInternal ? "internalComment" : "comment", eventId: created.id,
      actorId: actor.id, customerEmail: !created.isInternal, message: created.isInternal ? undefined : created.body });
    return created;
  });

  return comment;
}
