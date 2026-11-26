import { Role } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import { hasFeature, requireOrganizationId } from "@/lib/planLimits.mts";
import type { CreateCommentDtoType } from "../dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { fetchAndAuthorizeTicket } from "./ticket-shared.mts";
import MailService from "@/utils/mailer.mts";

export async function listComments(ticketId: string, actor: JWTPayload) {
  await fetchAndAuthorizeTicket(ticketId, actor);
  return prisma.ticketComment.findMany({
    where: { ticketId },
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

    return created;
  });

  const isInternal = dto.isInternal ?? false;
  const organizationId = requireOrganizationId(actor.organizationId);
  if (
    !isInternal &&
    (actor.role === Role.ORG_ADMIN || actor.role === Role.EMPLOYEE)
  ) {
    void (async () => {
      if (!(await hasFeature(organizationId, "emailNotifications"))) return;
      const organization = await prisma.organization.findUnique({
        where: { id: organizationId },
        select: { slug: true },
      });

      // Recipient resolution: customer POC email + ticket creator (if user with email)
      const recipientSet = new Set<string>();

      // Load full customer record from DB (ticket.customer may be sanitized if actor is EMPLOYEE)
      if (ticket.customerId) {
        const fullCustomer = await prisma.customer.findUnique({
          where: { id: ticket.customerId },
          select: { pocEmail: true },
        });
        if (fullCustomer?.pocEmail) {
          recipientSet.add(fullCustomer.pocEmail.trim().toLowerCase());
        }
      } else if (ticket.customer?.pocEmail) {
        recipientSet.add(ticket.customer.pocEmail.trim().toLowerCase());
      }

      if (ticket.createdByUserId && ticket.createdByUserId !== actor.id) {
        const creator = await prisma.user.findUnique({
          where: { id: ticket.createdByUserId },
          select: { email: true },
        });
        if (creator?.email) {
          recipientSet.add(creator.email.trim().toLowerCase());
        }
      }

      const recipients = Array.from(recipientSet);
      if (recipients.length === 0) return;

      await MailService.sendTicketComment(recipients, {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        comment: comment.body,
        authorName: actor.name,
        organizationSlug: organization?.slug,
      });
    })().catch((error) =>
      console.error("[mail] ticket comment customer notification failed:", error),
    );
  }

  return comment;
}
