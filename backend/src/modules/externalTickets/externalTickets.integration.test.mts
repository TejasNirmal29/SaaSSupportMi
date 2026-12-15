import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "node:crypto";
import { prisma } from "../../lib/prisma.mts";
import { vendorService } from "../vendors/service.mts";
import { ticketVendorService, hashToken } from "../tickets/services/ticket-vendor.mts";
import { externalTicketService } from "./service.mts";
import { createTicket } from "../tickets/services/ticket-create.mts";
import type { JWTPayload } from "../../lib/jwt.mts";

describe("External Vendor Ticket Management — Integration & Security", () => {
  let orgId = "";
  let disabledOrgId = "";
  let branch1Id = "";
  let branch2Id = "";
  let adminActor: JWTPayload;
  let disabledActor: JWTPayload;
  let vendor1Id = "";
  let ticketId = "";
  let rawToken = "";

  beforeAll(async () => {
    const plan = await prisma.plan.findFirst({ select: { id: true } });
    if (!plan) throw new Error("No Plan found in DB");

    const suffix = Date.now().toString(36);
    const org = await prisma.organization.create({
      data: {
        name: `VendorTestOrg-${suffix}`,
        slug: `vendor-test-${suffix}`,
        planId: plan.id,
        status: "ACTIVE",
        monthKey: 202612,
        settings: {
          tickets: {
            externalVendor: {
              enabled: true,
              requireBranchHeadApproval: true,
              accessValidityDays: 7,
            },
          },
        },
      },
    });
    orgId = org.id;

    const disabledOrg = await prisma.organization.create({
      data: {
        name: `DisabledVendorOrg-${suffix}`,
        slug: `disabled-vendor-${suffix}`,
        planId: plan.id,
        status: "ACTIVE",
        monthKey: 202612,
      },
    });
    disabledOrgId = disabledOrg.id;

    const b1 = await prisma.branch.create({ data: { organizationId: orgId, name: "HQ Branch", code: "HQ1" } });
    const b2 = await prisma.branch.create({ data: { organizationId: orgId, name: "West Branch", code: "WST" } });
    branch1Id = b1.id;
    branch2Id = b2.id;

    const admin = await prisma.user.create({
      data: {
        organizationId: orgId,
        name: "Test Branch Head",
        email: `bh-${suffix}@test.local`,
        phone: `99${suffix.slice(-8).padStart(8, "0")}`,
        passwordHash: "unused",
        role: "ORG_ADMIN",
        isSystemAdmin: true,
        branchId: branch1Id,
      },
    });
    await prisma.branch.update({ where: { id: branch1Id }, data: { managerId: admin.id } });

    adminActor = {
      id: admin.id,
      name: admin.name,
      role: "ORG_ADMIN",
      organizationId: orgId,
      isSystemAdmin: true,
      permissions: ["tickets:assign_vendor", "tickets:create"],
      tokenVersion: 0,
    } as unknown as JWTPayload;

    disabledActor = {
      ...adminActor,
      organizationId: disabledOrgId,
    };

    const vendor = await vendorService.create(adminActor, {
      name: "CoolAir Services",
      code: `VND-${suffix}`,
      contactPerson: "Ramesh",
      email: "ramesh@coolair.local",
    });
    vendor1Id = vendor.id;

    const ticket = await prisma.ticket.create({
      data: {
        organizationId: orgId,
        ticketNo: `TKT-${suffix}`,
        subject: "HVAC unit not cooling",
        description: "Server room AC is blowing warm air",
        branchId: branch1Id,
        priority: "HIGH",
        createdByUserId: admin.id,
      },
    });
    ticketId = ticket.id;
  });

  afterAll(async () => {
    if (orgId) await prisma.organization.delete({ where: { id: orgId } }).catch(() => {});
    if (disabledOrgId) await prisma.organization.delete({ where: { id: disabledOrgId } }).catch(() => {});
  });

  it("blocks external vendor assignment when feature is disabled for org", async () => {
    await expect(
      ticketVendorService.assignToExternalVendor(disabledActor, ticketId, {
        vendorId: "nonexistent",
        recipientEmails: ["v@test.local"],
      }),
    ).rejects.toThrow(/disabled/i);
  });

  it("keeps vendors organization-wide across ticket branches", async () => {
    const organizationVendors = await vendorService.list(adminActor, {
      isActive: "true",
    });
    expect(organizationVendors.some((vendor) => vendor.id === vendor1Id)).toBe(true);

    const ticket = await prisma.ticket.create({
      data: {
        organizationId: orgId,
        ticketNo: `TKT-CROSS-${Date.now().toString(36)}`,
        subject: "West branch HVAC check",
        description: "Verify organization-wide vendor availability.",
        branchId: branch2Id,
        priority: "MEDIUM",
        createdByUserId: adminActor.id,
      },
    });
    const preview = await ticketVendorService.assignToExternalVendor(adminActor, ticket.id, {
      vendorId: vendor1Id,
      recipientEmails: ["ramesh@coolair.local"],
      previewOnly: true,
    });
    expect(preview.previewOnly).toBe(true);
    expect(preview.preview?.vendorName).toBe("CoolAir Services");
  });

  it("deactivates removed vendor contacts so they cannot be selected for new assignments", async () => {
    const suffix = Date.now().toString(36);
    const vendor = await vendorService.create(adminActor, {
      name: "Contact Rotation Vendor",
      code: `ROT-${suffix}`,
      contactPerson: "Old Contact",
      email: `old-${suffix}@vendor.test`,
    });
    const updated = await vendorService.update(adminActor, vendor.id, {
      contactPerson: "New Contact",
      email: `new-${suffix}@vendor.test`,
      additionalEmails: [],
    });
    expect(updated.contacts.filter((contact) => contact.isActive).map((contact) => contact.email))
      .toEqual([`new-${suffix}@vendor.test`]);
    await expect(ticketVendorService.assignToExternalVendor(adminActor, ticketId, {
      vendorId: vendor.id,
      recipientEmails: [`old-${suffix}@vendor.test`],
      previewOnly: true,
    })).rejects.toThrow(/not an authorized contact/i);
  });

  it("enforces ticket visibility on every vendor-management operation", async () => {
    const suffix = Date.now().toString(36);
    const branchRole = await prisma.orgRole.create({
      data: {
        organizationId: orgId,
        name: `Branch Scoped ${suffix}`,
        slug: `branch-scoped-${suffix}`,
        baseRole: "EMPLOYEE",
        ticketVisibility: "BRANCH",
      },
    });
    const employee = await prisma.user.create({
      data: {
        organizationId: orgId,
        name: "West Branch Employee",
        email: `west-${suffix}@test.local`,
        phone: `98${suffix.slice(-8).padStart(8, "0")}`,
        passwordHash: "unused",
        role: "EMPLOYEE",
        isActive: true,
        orgRoleId: branchRole.id,
        branchId: branch2Id,
      },
    });
    const branchActor = {
      id: employee.id,
      name: employee.name,
      role: "EMPLOYEE",
      organizationId: orgId,
      orgRoleSlug: branchRole.slug,
      isSystemAdmin: false,
      ticketVisibility: "BRANCH",
      permissions: ["tickets:read", "tickets:assign_vendor", "tickets:approve_vendor", "tickets:reopen"],
      tokenVersion: 0,
    } as unknown as JWTPayload;

    const operations = [
      () => ticketVendorService.getVendorDetails(branchActor, ticketId),
      () => ticketVendorService.revokeVendorAccess(branchActor, ticketId),
      () => ticketVendorService.reviewVendorCompletion(branchActor, ticketId, { action: "REJECT", remarks: "No" }),
      () => ticketVendorService.reopenTicket(branchActor, ticketId, { reason: "Not this branch" }),
      () => ticketVendorService.assignToExternalVendor(branchActor, ticketId, {
        vendorId: vendor1Id,
        recipientEmails: ["ramesh@coolair.local"],
      }),
    ];
    for (const operation of operations) {
      await expect(operation()).rejects.toThrow(/access to this ticket/i);
    }
  });

  it("creates ticket plus pending approval atomically and deduplicates repeat submissions", async () => {
    const key = crypto.randomUUID();
    const subject = `Atomic vendor approval ${key}`;
    const input = {
      channel: "INTERNAL" as const,
      subject,
      description: "Verify atomic vendor approval creation and email queueing.",
      branchId: branch1Id,
      priority: "HIGH" as const,
      createRequestKey: key,
      vendorAssignment: { vendorId: vendor1Id, recipientEmails: ["ramesh@coolair.local"] },
    };
    const [first, concurrentRepeat] = await Promise.all([
      createTicket(input, adminActor),
      createTicket(input, adminActor),
    ]);
    expect(concurrentRepeat.id).toBe(first.id);
    expect((await createTicket(input, adminActor)).id).toBe(first.id);
    await expect(createTicket({ ...input, subject: `${subject} changed` }, adminActor))
      .rejects.toThrow(/already used for a different/i);

    const [ticket, approvalCount, outboxCount, duplicateCount] = await Promise.all([
      prisma.ticket.findUnique({ where: { id: first.id } }),
      prisma.ticketApproval.count({ where: { ticketId: first.id, status: "PENDING_APPROVAL" } }),
      prisma.ticketEmailOutbox.count({ where: { ticketId: first.id, emailType: "VENDOR_APPROVAL_REQUESTED" } }),
      prisma.ticket.count({ where: { organizationId: orgId, createRequestKey: key } }),
    ]);
    expect(ticket).toMatchObject({ fulfillmentType: "EXTERNAL_VENDOR", approvalStatus: "PENDING_APPROVAL" });
    expect(approvalCount).toBe(1);
    expect(outboxCount).toBe(1);
    expect(duplicateCount).toBe(1);
  }, 15000);

  it("rolls back a new ticket when vendor validation fails", async () => {
    const key = crypto.randomUUID();
    await expect(createTicket({
      channel: "INTERNAL",
      subject: `Atomic rollback ${key}`,
      description: "This request must roll back when vendor validation fails.",
      branchId: branch1Id,
      priority: "MEDIUM",
      createRequestKey: key,
      vendorAssignment: { vendorId: "missing-vendor", recipientEmails: ["nobody@invalid.local"] },
    }, adminActor)).rejects.toThrow(/active vendor/i);
    expect(await prisma.ticket.count({ where: { organizationId: orgId, createRequestKey: key } })).toBe(0);
    expect(await prisma.ticketApproval.count({ where: { organizationId: orgId, ticket: { createRequestKey: key } } })).toBe(0);
    expect(await prisma.ticketVendorAssignment.count({ where: { organizationId: orgId, ticket: { createRequestKey: key } } })).toBe(0);
  });

  it("rolls back ticket and pending approval if approval notification cannot be queued", async () => {
    const key = crypto.randomUUID();
    const beforeOutbox = await prisma.ticketEmailOutbox.count({ where: { organizationId: orgId } });
    await prisma.branch.update({ where: { id: branch1Id }, data: { managerId: null } });
    try {
      await expect(createTicket({
        channel: "INTERNAL",
        subject: `Approval rollback ${key}`,
        description: "This request must roll back when approval notification cannot be queued.",
        branchId: branch1Id,
        priority: "HIGH",
        createRequestKey: key,
        vendorAssignment: { vendorId: vendor1Id, recipientEmails: ["ramesh@coolair.local"] },
      }, adminActor)).rejects.toThrow(/Branch Head email is required/i);
      expect(await prisma.ticket.count({ where: { organizationId: orgId, createRequestKey: key } })).toBe(0);
      expect(await prisma.ticketApproval.count({ where: { organizationId: orgId, ticket: { createRequestKey: key } } })).toBe(0);
      expect(await prisma.ticketEmailOutbox.count({ where: { organizationId: orgId } })).toBe(beforeOutbox);
    } finally {
      await prisma.branch.update({ where: { id: branch1Id }, data: { managerId: adminActor.id } });
    }
  });

  it("creates direct vendor assignment, access grants and outbox in the ticket transaction", async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { settings: { tickets: { externalVendor: { enabled: true, requireBranchHeadApproval: false, accessValidityDays: 7 } } } },
    });
    const ticket = await createTicket({
      channel: "INTERNAL",
      subject: `Atomic direct vendor ${crypto.randomUUID()}`,
      description: "Verify direct vendor assignment is committed with the ticket.",
      branchId: branch1Id,
      priority: "HIGH",
      createRequestKey: crypto.randomUUID(),
      vendorAssignment: { vendorId: vendor1Id, recipientEmails: ["ramesh@coolair.local"] },
    }, adminActor);
    const [persisted, assignment, grant, email] = await Promise.all([
      prisma.ticket.findUnique({ where: { id: ticket.id } }),
      prisma.ticketVendorAssignment.findFirst({ where: { ticketId: ticket.id, isActive: true } }),
      prisma.vendorAccessGrant.findFirst({ where: { ticketId: ticket.id } }),
      prisma.ticketEmailOutbox.findFirst({ where: { ticketId: ticket.id, emailType: "VENDOR_ASSIGNED" } }),
    ]);
    expect(persisted).toMatchObject({ fulfillmentType: "EXTERNAL_VENDOR", approvalStatus: "APPROVED", vendorWorkStatus: "ASSIGNED" });
    expect(assignment?.vendorId).toBe(vendor1Id);
    expect(grant?.assignmentId).toBe(assignment?.id);
    expect(email?.status).toBe("pending");
  });

  it("runs Branch Head approval, OTP verification, status updates, and closure revocation", async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { settings: { tickets: { externalVendor: { enabled: true, requireBranchHeadApproval: true, accessValidityDays: 7 } } } },
    });
    // 1. Request approval
    const reqRes = await ticketVendorService.assignToExternalVendor(adminActor, ticketId, {
      vendorId: vendor1Id,
      recipientEmails: ["ramesh@coolair.local"],
      instructions: "Call security desk on arrival",
    });
    expect(reqRes.approvalRequired).toBe(true);

    // 2. Reject without remarks fails
    await expect(
      ticketVendorService.decideVendorApproval(adminActor, ticketId, { decision: "REJECT", remarks: "" }),
    ).rejects.toThrow(/remarks are required/i);

    // 3. Concurrent approval requests must produce one assignment and one winner.
    const approvalResults = await Promise.allSettled([
      ticketVendorService.decideVendorApproval(adminActor, ticketId, { decision: "APPROVE" }),
      ticketVendorService.decideVendorApproval(adminActor, ticketId, { decision: "APPROVE" }),
    ]);
    const successfulApprovals = approvalResults.filter((result) => result.status === "fulfilled");
    expect(successfulApprovals).toHaveLength(1);
    const appRes = (successfulApprovals[0] as PromiseFulfilledResult<{ status: string }>).value;
    expect(appRes.status).toBe("APPROVED");
    expect(await prisma.ticketVendorAssignment.count({ where: { ticketId, isActive: true } })).toBe(1);

    // Grab the outbox email & extract token
    const outbox = await prisma.ticketEmailOutbox.findFirst({
      where: { ticketId, emailType: "VENDOR_ASSIGNED" },
      orderBy: { createdAt: "desc" },
    });
    expect(outbox).toBeTruthy();
    expect(outbox!.subject).toContain("[SupportMI] New Service Ticket Assigned");
    const match = outbox!.htmlBody.match(/token=([^"&]+)/);
    expect(match).toBeTruthy();
    rawToken = decodeURIComponent(match![1]);

    await expect(
      ticketVendorService.resendVendorLink(adminActor, ticketId, "unrelated@outside.example"),
    ).rejects.toThrow(/authorized contact/i);

    const originalGrant = await prisma.vendorAccessGrant.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    expect(originalGrant).toBeTruthy();
    const revokedToken = "revoked-grant-token";
    await prisma.vendorAccessGrant.create({
      data: {
        organizationId: originalGrant!.organizationId,
        ticketId: originalGrant!.ticketId,
        vendorId: originalGrant!.vendorId,
        assignmentId: originalGrant!.assignmentId,
        recipientEmail: originalGrant!.recipientEmail,
        tokenHash: hashToken(revokedToken),
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        revokeReason: "Integration test revocation",
      },
    });
    await expect(externalTicketService.renewExpiredLink(revokedToken)).rejects.toThrow(/not available/i);

    // 4. Check access token (non-consuming)
    const access = await externalTicketService.checkAccessToken(rawToken);
    expect(access.state).toBe("OTP_REQUIRED");

    // 5. Request OTP & test invalid OTP attempt
    await externalTicketService.requestOtp(rawToken);
    await expect(externalTicketService.verifyOtp(rawToken, "000000")).rejects.toThrow(/Invalid OTP/i);

    // Set known OTP hash for deterministic verification
    const challenge = await prisma.vendorOtpChallenge.findFirst({ orderBy: { createdAt: "desc" } });
    await prisma.vendorOtpChallenge.update({
      where: { id: challenge!.id },
      data: { otpHash: hashToken("654321") },
    });
    const sessionRes = await externalTicketService.verifyOtp(rawToken, "654321");
    expect(sessionRes.rawSession).toBeTruthy();
    await expect(externalTicketService.verifyOtp(rawToken, "654321")).rejects.toThrow(/already used|expired/i);

    let currentSessionToken = sessionRes.rawSession;
    let session = await externalTicketService.resolveActiveSession(currentSessionToken);
    expect(session.grant.ticketId).toBe(ticketId);

    const secondTicket = await prisma.ticket.create({
      data: {
        organizationId: orgId,
        ticketNo: `TKT-PORTAL-${Date.now().toString(36)}`,
        subject: "Vendor portal additional assignment",
        description: "Verify vendor portal ticket isolation.",
        branchId: branch2Id,
        priority: "MEDIUM",
        createdByUserId: adminActor.id,
      },
    });
    const secondAssignment = await prisma.ticketVendorAssignment.create({
      data: {
        organizationId: orgId,
        ticketId: secondTicket.id,
        vendorId: vendor1Id,
        recipientEmails: ["ramesh@coolair.local"],
      },
    });
    await prisma.vendorAccessGrant.create({
      data: {
        organizationId: orgId,
        ticketId: secondTicket.id,
        vendorId: vendor1Id,
        assignmentId: secondAssignment.id,
        recipientEmail: "ramesh@coolair.local",
        tokenHash: hashToken(`portal-test-${crypto.randomUUID()}`),
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const portal = await externalTicketService.listPortalTickets(session, {
      search: "Vendor portal additional assignment",
      limit: 1,
    });
    expect(portal.total).toBe(1);
    expect(portal.tickets).toHaveLength(1);
    expect(portal.tickets.map((item) => item.id)).toContain(secondTicket.id);

    const selected = await externalTicketService.openPortalTicket(session, secondTicket.id);
    await expect(externalTicketService.resolveActiveSession(currentSessionToken)).rejects.toThrow(/revoked|expired/i);
    currentSessionToken = selected.rawSession;
    const selectedSession = await externalTicketService.resolveActiveSession(selected.rawSession);
    expect(selectedSession.grant.ticketId).toBe(secondTicket.id);

    const privateTicket = await prisma.ticket.create({
      data: {
        organizationId: orgId,
        ticketNo: `TKT-PRIVATE-${Date.now().toString(36)}`,
        subject: "Ticket for another vendor contact",
        description: "This must not be visible in the signed-in vendor portal.",
        branchId: branch2Id,
        priority: "LOW",
        createdByUserId: adminActor.id,
      },
    });
    const privateAssignment = await prisma.ticketVendorAssignment.create({
      data: {
        organizationId: orgId,
        ticketId: privateTicket.id,
        vendorId: vendor1Id,
        recipientEmails: ["different-contact@coolair.local"],
      },
    });
    await prisma.vendorAccessGrant.create({
      data: {
        organizationId: orgId,
        ticketId: privateTicket.id,
        vendorId: vendor1Id,
        assignmentId: privateAssignment.id,
        recipientEmail: "different-contact@coolair.local",
        tokenHash: hashToken(`portal-private-${crypto.randomUUID()}`),
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    expect((await externalTicketService.listPortalTickets(selectedSession)).tickets.map((item) => item.id))
      .not.toContain(privateTicket.id);
    await expect(externalTicketService.openPortalTicket(selectedSession, privateTicket.id)).rejects.toThrow(/not available/i);

    const currentTicketSession = await externalTicketService.openPortalTicket(selectedSession, ticketId);
    currentSessionToken = currentTicketSession.rawSession;
    session = await externalTicketService.resolveActiveSession(currentSessionToken);

    const sharedAttachment = await prisma.ticketAttachment.create({
      data: {
        ticketId,
        fileName: "shared-with-current-vendor.pdf",
        fileUrl: "tickets/attachments/shared.pdf",
        uploadedById: null,
        isVendorVisible: true,
      },
    });
    const previousVendorAttachment = await prisma.ticketAttachment.create({
      data: {
        ticketId,
        fileName: "previous-vendor-only.pdf",
        fileUrl: "tickets/attachments/previous.pdf",
        uploadedById: null,
        vendorAssignmentId: "previous-assignment",
        isVendorVisible: true,
      },
    });
    await prisma.ticketVendorAssignment.update({
      where: { id: session.grant.assignmentId },
      data: { sharedAttachmentIds: [sharedAttachment.id] },
    });
    await prisma.ticketStatusHistory.create({
      data: {
        ticketId,
        fromStatus: "OPEN",
        toStatus: "OPEN",
        actorId: adminActor.id,
        actorName: "Branch Administrator",
        actorType: "USER",
        note: "Private internal review note",
      },
    });
    const vendorTicket = await externalTicketService.getTicketForVendor(
      session.id,
      ticketId,
      session.grantId,
    );
    expect(vendorTicket.attachments.map((attachment) => attachment.id)).toContain(sharedAttachment.id);
    expect(vendorTicket.attachments.map((attachment) => attachment.id)).not.toContain(previousVendorAttachment.id);
    expect(vendorTicket.history.some((entry) => "note" in entry)).toBe(false);

    // 6. Vendor updates status
    const ctx = {
      ticketId,
      organizationId: orgId,
      assignmentId: session.grant.assignmentId,
      recipientEmail: session.grant.recipientEmail,
      vendorName: session.grant.vendor.name,
    };
    await externalTicketService.updateVendorStatus(ctx, { workStatus: "IN_PROGRESS", technicianName: "Suresh" });
    await expect(
      externalTicketService.updateVendorStatus(ctx, { workStatus: "PARTIALLY_COMPLETED" }),
    ).rejects.toThrow(/Remarks are required/i);
    await externalTicketService.updateVendorStatus(ctx, {
      workStatus: "PARTIALLY_COMPLETED",
      remarks: "Waiting for spare compressor",
    });

    // Closure evidence must belong to this ticket, assignment, and recipient.
    const foreignEvidence = await prisma.ticketAttachment.create({
      data: {
        ticketId: secondTicket.id,
        fileName: "foreign-evidence.pdf",
        fileUrl: "tickets/attachments/foreign-evidence.pdf",
        uploadedById: null,
        uploadedByVendorEmail: session.grant.recipientEmail,
        vendorAssignmentId: secondAssignment.id,
        isVendorVisible: true,
      },
    });
    await expect(externalTicketService.requestClosure(ctx, {
      workCompleted: "Replaced compressor and tested cooling",
      resolutionSummary: "HVAC restored to normal",
      evidenceAttachmentIds: [foreignEvidence.id],
    })).rejects.toThrow(/Evidence must be uploaded/i);
    await expect(externalTicketService.requestClosure(ctx, {
      workCompleted: "Replaced compressor and tested cooling",
      resolutionSummary: "HVAC restored to normal",
      evidenceAttachmentIds: ["a", "b", "c"],
    })).rejects.toThrow();

    // 7. Vendor submits completion
    await externalTicketService.requestClosure(ctx, {
      workCompleted: "Replaced compressor and tested cooling",
      resolutionSummary: "HVAC restored to normal",
    });

    // 8. Branch Head approves & closes -> immediately revokes token & session
    const closeRes = await ticketVendorService.reviewVendorCompletion(adminActor, ticketId, {
      action: "APPROVE_AND_CLOSE",
    });
    expect(closeRes.status).toBe("CLOSED");

    const afterCloseAccess = await externalTicketService.checkAccessToken(rawToken);
    expect(afterCloseAccess.state).toBe("UNAVAILABLE");
    await expect(externalTicketService.resolveActiveSession(currentSessionToken)).rejects.toThrow(/revoked|expired/i);

    // 9. Renewal blocked after closure
    await expect(externalTicketService.renewExpiredLink(rawToken)).rejects.toThrow(/not available/i);
  });
});
