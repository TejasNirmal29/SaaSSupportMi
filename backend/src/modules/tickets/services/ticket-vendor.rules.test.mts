import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findTicket: vi.fn(),
  findOrganization: vi.fn(),
  findApproval: vi.fn(),
}));

vi.mock("@/lib/prisma.mts", () => ({
  prisma: {
    ticket: { findFirst: mocks.findTicket },
    organization: { findUnique: mocks.findOrganization },
    ticketApproval: { findFirst: mocks.findApproval },
  },
}));

vi.mock("./ticket-shared.mts", () => ({
  fetchAndAuthorizeTicket: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/ticketAccess.mts", () => ({
  assertActorCanUseBranch: vi.fn().mockResolvedValue(undefined),
}));

import { TicketVendorService } from "./ticket-vendor.mts";

describe("TicketVendorService customer workflow rules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findTicket.mockResolvedValue({
      id: "ticket_1",
      status: "OPEN",
      channel: "INTERNAL",
      fulfillmentType: "INTERNAL_TEAM",
      customerId: null,
    });
    mocks.findOrganization.mockResolvedValue({
      settings: { tickets: { ticketRules: { customerEnabled: false } } },
    });
  });

  it.each(["CONVERT_TO_CUSTOMER", "CHANGE_CUSTOMER"] as const)(
    "rejects %s while customer tickets are disabled",
    async (operation) => {
      const service = new TicketVendorService();
      await expect(
        service.convertTicket(
          { id: "user_1", organizationId: "org_1", permissions: ["tickets:update"] } as never,
          "ticket_1",
          { operation, reason: "Test conversion", customerId: "customer_1" },
        ),
      ).rejects.toThrow("Customer tickets are disabled for this organization");
    },
  );

  it("does not approve a pending vendor assignment after the workflow is disabled", async () => {
    mocks.findApproval.mockResolvedValue({
      id: "approval_1",
      branchId: "branch_1",
      ticket: { organization: { name: "Example", settings: { tickets: { externalVendor: { enabled: false } } } } },
    });
    const service = new TicketVendorService();

    await expect(
      service.decideVendorApproval(
        { id: "user_1", organizationId: "org_1", permissions: ["tickets:approve_vendor"] } as never,
        "ticket_1",
        { decision: "APPROVE" },
      ),
    ).rejects.toThrow("External vendor workflow is disabled for this organization");
  });

  it("does not issue or email a vendor link after the workflow is disabled", async () => {
    mocks.findTicket.mockResolvedValue({
      id: "ticket_1",
      status: "OPEN",
      organization: { name: "Example", settings: { tickets: { externalVendor: { enabled: false } } } },
      branchId: null,
      vendorAssignments: [{
        id: "assignment_1",
        recipientEmails: ["vendor@example.test"],
        vendor: { id: "vendor_1", name: "Vendor" },
      }],
    });
    const service = new TicketVendorService();

    await expect(
      service.resendVendorLink(
        { id: "user_1", organizationId: "org_1", permissions: ["tickets:assign_vendor"] } as never,
        "ticket_1",
        "vendor@example.test",
        undefined,
        true,
      ),
    ).rejects.toThrow("External vendor workflow is disabled for this organization");
  });
});
