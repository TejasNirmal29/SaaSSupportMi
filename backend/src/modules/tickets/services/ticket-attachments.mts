import { prisma } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { fetchAndAuthorizeTicket } from "./ticket-shared.mts";

export async function listAttachments(ticketId: string, actor: JWTPayload) {
  await fetchAndAuthorizeTicket(ticketId, actor);
  return prisma.ticketAttachment.findMany({
    where: { ticketId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      ticketId: true,
      fileName: true,
      fileUrl: true,
      mimeType: true,
      uploadedById: true,
      createdAt: true,
      uploadedBy: { select: { id: true, name: true } },
    },
  });
}

export async function createAttachment(
  ticketId: string,
  actor: JWTPayload,
  file: {
    fileName: string;
    fileUrl: string;
    mimeType?: string | null;
  },
) {
  await fetchAndAuthorizeTicket(ticketId, actor);

  return prisma.ticketAttachment.create({
    data: {
      ticketId,
      fileName: file.fileName,
      fileUrl: file.fileUrl,
      mimeType: file.mimeType ?? null,
      uploadedById: actor.id,
    },
    select: {
      id: true,
      ticketId: true,
      fileName: true,
      fileUrl: true,
      mimeType: true,
      uploadedById: true,
      createdAt: true,
    },
  });
}
