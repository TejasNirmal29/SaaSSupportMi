import { describe, expect, it, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  find: vi.fn(), update: vi.fn(), send: vi.fn(),
}));
vi.mock("@/lib/prisma.mts", () => ({ prisma: { ticket: { findFirst: mocks.find }, $executeRaw: mocks.update } }));
vi.mock("@/utils/mailer.mts", () => ({ default: { sendTicketVerification: mocks.send } }));
import { trackTicket, requestTicketVerification, verifyTicketDetails } from "./service.mts";

const row = () => ({
  id: "ticket-1", publicId: "SM-" + "A".repeat(32), ticketNo: "TKT-1", organizationId: "org-1",
  organization: { name: "Acme", status: "ACTIVE" }, channel: "EXTERNAL",
  customer: { pocEmail: "contact@example.test", isActive: true, organizationId: "org-1" }, requestedByUser: null,
  subject: "Private subject", description: "Private description", status: "OPEN", priority: "HIGH",
  createdAt: new Date(), updatedAt: new Date(), closedAt: null,
  comments: [{ body: "Public reply", authorName: "Support", createdAt: new Date() }],
  statusHistory: [{ fromStatus: null, toStatus: "OPEN", changedAt: new Date() }],
});
beforeEach(() => {
  vi.resetAllMocks();
  process.env.JWT_SECRET = "test-ticket-verification-secret";
  mocks.find.mockResolvedValue(row());
  mocks.update.mockResolvedValue(1);
  mocks.send.mockResolvedValue(undefined);
});

describe("public ticket tracking", () => {
  it("returns status only and scopes legacy lookups by organization", async () => {
    const result = await trackTicket({ orgSlug: "acme", ticketNo: "TKT-1" });
    expect(result.organizationName).toBe("Acme");
    for (const field of ["subject", "description", "comments", "timeline", "customer"]) expect(result).not.toHaveProperty(field);
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      channel: "EXTERNAL", ticketNo: "TKT-1", organization: { slug: "acme", status: { not: "SUSPENDED" } },
    }) }));
  });
  it("looks up a globally unique public ID and returns generic not found", async () => {
    mocks.find.mockResolvedValue(null);
    await expect(trackTicket({ publicId: row().publicId })).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ publicId: row().publicId }) }));
    await expect(requestTicketVerification({ publicId: row().publicId })).resolves.toBeUndefined();
  });
  it("requires a signed, unexpired email proof for details and binds it to the current contact", async () => {
    await requestTicketVerification({ publicId: row().publicId });
    const [email, link] = mocks.send.mock.calls[0];
    expect(email).toBe("contact@example.test");
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get("verify")!;
    const result = await verifyTicketDetails(token);
    expect(result.verified).toBe(true);
    expect(result.comments[0].body).toBe("Public reply");
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({
      comments: expect.objectContaining({ where: { isInternal: false } }),
    }) }));
    await expect(verifyTicketDetails(token + "x")).rejects.toMatchObject({ statusCode: 401 });
    mocks.find.mockResolvedValue({ ...row(), customer: { pocEmail: "changed@example.test", isActive: true } });
    await expect(verifyTicketDetails(token)).rejects.toMatchObject({ statusCode: 401 });
  });
  it("does not send repeated verification messages during cooldown", async () => {
    mocks.update.mockResolvedValue(0);
    await requestTicketVerification({ publicId: row().publicId });
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
