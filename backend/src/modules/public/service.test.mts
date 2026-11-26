import { describe, expect, it, vi, beforeEach } from "vitest";

const findUniqueOrg = vi.hoisted(() => vi.fn());
const findFirstTicket = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    organization: { findUnique: findUniqueOrg },
    ticket: { findFirst: findFirstTicket },
  },
}));

import { trackTicket } from "./service.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

describe("trackTicket", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns sanitized DTO without actor/assignee fields", async () => {
    findUniqueOrg.mockResolvedValue({
      id: "org1",
      name: "Acme",
      status: "ACTIVE",
    });
    findFirstTicket.mockResolvedValue({
      ticketNo: "TKT-20260723-001",
      status: "OPEN",
      priority: "HIGH",
      subject: "Printer down",
      description: "Main AC chiller unit failure",
      createdAt: new Date("2026-07-23T10:00:00Z"),
      updatedAt: new Date("2026-07-23T10:00:00Z"),
      closedAt: null,
      comments: [],
      statusHistory: [
        {
          fromStatus: null,
          toStatus: "OPEN",
          changedAt: new Date("2026-07-23T10:00:00Z"),
        },
      ],
    });

    const result = await trackTicket({
      orgSlug: "acme",
      ticketNo: "TKT-20260723-001",
    });

    expect(result.organizationName).toBe("Acme");
    expect(result.ticketNo).toBe("TKT-20260723-001");
    expect(result.description).toBe("Main AC chiller unit failure");
    expect(result.timeline[0]).toEqual({
      fromStatus: null,
      toStatus: "OPEN",
      createdAt: new Date("2026-07-23T10:00:00Z"),
    });
    expect(result).not.toHaveProperty("assignee");
    expect(result).not.toHaveProperty("workNotes");
    expect(JSON.stringify(result)).not.toMatch(/actor|note/i);
  });

  it("throws same not-found for missing org", async () => {
    findUniqueOrg.mockResolvedValue(null);
    await expect(
      trackTicket({ orgSlug: "missing", ticketNo: "TKT-1" }),
    ).rejects.toMatchObject({ message: "Ticket not found", statusCode: 404 });
  });

  it("throws not-found for suspended org", async () => {
    findUniqueOrg.mockResolvedValue({
      id: "org1",
      name: "Acme",
      status: "SUSPENDED",
    });
    await expect(
      trackTicket({ orgSlug: "acme", ticketNo: "TKT-1" }),
    ).rejects.toBeInstanceOf(AppError);
  });
});
