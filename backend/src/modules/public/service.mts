import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import MailService from "@/utils/mailer.mts";
import type { TrackTicketQueryDtoType } from "./dto.mts";

const notFound = () => new AppError("Ticket not found", 404);
const key = () => {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required");
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update("supportmi-public-ticket-verification-v1").digest();
};
const emailProof = (email: string) => crypto.createHmac("sha256", key()).update(email.trim().toLowerCase()).digest("hex");

const summarySelect = {
  id: true, publicId: true, ticketNo: true, channel: true, status: true, priority: true,
  createdAt: true, updatedAt: true, closedAt: true,
  organization: { select: { name: true, status: true } },
  customer: { select: { pocEmail: true, isActive: true, organizationId: true, deletedAt: true } },
  requestedByUser: { select: { email: true, isActive: true, organizationId: true } },
  organizationId: true,
} as const;
const detailSelect = {
  ...summarySelect, subject: true, description: true,
  comments: { where: { isInternal: false }, orderBy: { createdAt: "asc" as const },
    select: { body: true, authorName: true, createdAt: true } },
  statusHistory: { orderBy: { changedAt: "asc" as const },
    select: { fromStatus: true, toStatus: true, changedAt: true } },
} as const;

async function findTicket(query: TrackTicketQueryDtoType) {
  if (!query.publicId && (!query.orgSlug || !query.ticketNo)) throw notFound();
  const ticket = await prisma.ticket.findFirst({ where: {
    deletedAt: null, channel: "EXTERNAL", organization: { status: { not: "SUSPENDED" }, ...(query.publicId ? {} : { slug: query.orgSlug }) },
    ...(query.publicId ? { publicId: query.publicId } : { ticketNo: query.ticketNo }),
  }, select: summarySelect });
  if (!ticket) throw notFound();
  return ticket;
}

function contactEmail(ticket: Awaited<ReturnType<typeof findTicket>>) {
  if (ticket.channel === "EXTERNAL") return ticket.customer?.isActive && !ticket.customer.deletedAt && ticket.customer.organizationId === ticket.organizationId ? ticket.customer.pocEmail : null;
  const user = ticket.requestedByUser;
  return user?.isActive && user.organizationId === ticket.organizationId ? user.email : null;
}

function summary(ticket: Awaited<ReturnType<typeof findTicket>>) {
  return { publicId: ticket.publicId, ticketNo: ticket.ticketNo, status: ticket.status, priority: ticket.priority,
    createdAt: ticket.createdAt, updatedAt: ticket.updatedAt, closedAt: ticket.closedAt,
    organizationName: ticket.organization.name, verified: false, canVerify: !!contactEmail(ticket) };
}

export async function trackTicket(query: TrackTicketQueryDtoType) {
  return summary(await findTicket(query));
}

export async function requestTicketVerification(query: TrackTicketQueryDtoType) {
  const ticket = await findTicket(query).catch(err => {
    if (err instanceof AppError && err.statusCode === 404) return null;
    throw err;
  });
  if (!ticket) return;
  const email = contactEmail(ticket);
  if (!email) return;
  const claimed = await prisma.$executeRaw`UPDATE "tickets" SET "trackingVerificationSentAt" = NOW()
    WHERE id = ${ticket.id} AND "deletedAt" IS NULL AND
    ("trackingVerificationSentAt" IS NULL OR "trackingVerificationSentAt" < NOW() - INTERVAL '60 seconds')`;
  if (!claimed) return;
  const token = jwt.sign({ ticketId: ticket.id, emailProof: emailProof(email) }, key(),
    { algorithm: "HS256", audience: "supportmi-ticket-details", expiresIn: "15m" });
  const link = appPublicUrl("/track") + "#verify=" + encodeURIComponent(token);
  try { await MailService.sendTicketVerification(email, link); }
  catch { console.error("[mail] Ticket verification email could not be sent."); }
}

export async function verifyTicketDetails(token: string) {
  let proof: { ticketId: string; emailProof: string };
  try { proof = jwt.verify(token, key(), { algorithms: ["HS256"], audience: "supportmi-ticket-details" }) as typeof proof; }
  catch { throw new AppError("Invalid or expired verification link", 401); }
  const ticket = await prisma.ticket.findFirst({ where: { id: proof.ticketId, deletedAt: null,
    organization: { status: { not: "SUSPENDED" } } }, select: detailSelect });
  const email = ticket && contactEmail(ticket);
  if (!ticket || !email || !proof.emailProof || emailProof(email) !== proof.emailProof)
    throw new AppError("Invalid or expired verification link", 401);
  return { ...summary(ticket), verified: true, subject: ticket.subject, description: ticket.description,
    comments: ticket.comments, timeline: ticket.statusHistory.map(h => ({
      fromStatus: h.fromStatus, toStatus: h.toStatus, createdAt: h.changedAt,
    })) };
}
