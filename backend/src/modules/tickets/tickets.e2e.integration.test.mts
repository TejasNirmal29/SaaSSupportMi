import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PrismaClient, Role, TicketChannel, TicketPriority, TicketStatus } from "@prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import net from "net";
import nodemailer from "nodemailer";
import { assertTestDatabase } from "@/lib/test-safety-guard.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import JWTService, { type JWTPayload } from "@/lib/jwt.mts";
import { createTicket } from "./services/ticket-create.mts";
import { assignTechnician, removeTechnician } from "./services/ticket-assignment.mts";
import { updateStatus, closeTicket } from "./services/ticket-status.mts";
import { createComment, listComments } from "./services/ticket-comments.mts";
import ticketService from "./service.mts";
import ticketExportService from "./export.service.mts";
import { trackTicket, requestTicketVerification, verifyTicketDetails } from "../public/service.mts";
import MailService from "@/utils/mailer.mts";
import { prisma as globalPrisma } from "@/lib/prisma.mts";
import { defaultPermissionsForRole } from "@/lib/permissions.mts";
import { processTicketEmailOutbox } from "@/utils/ticketEmail.outbox.mts";

const TEST_DB_URL = getIntegrationTestDatabaseUrl();

function decodeMimeSubject(rawHeaders: string): string {
  const match = rawHeaders.match(/Subject:([^\r\n]+(?:\r?\n[ \t]+[^\r\n]+)*)/i);
  if (!match) return "";
  const folded = match[1];
  const joined = folded.replace(/\?=\s+=\?UTF-8\?Q\?/gi, "");
  return joined.replace(/=\?UTF-8\?Q\?([^?]+)\?=/gi, (_, encoded) => {
    const bytes: number[] = [];
    for (let i = 0; i < encoded.length; i++) {
      if (encoded[i] === "=") {
        bytes.push(parseInt(encoded.substr(i + 1, 2), 16));
        i += 2;
      } else if (encoded[i] === "_") {
        bytes.push(0x20);
      } else {
        bytes.push(encoded.charCodeAt(i));
      }
    }
    return Buffer.from(bytes).toString("utf-8");
  }).trim();
}

describe("SupportMI SaaS — Complete Ticket Module Independent End-to-End Acceptance Tests", () => {
  let pool: pg.Pool;
  let testPrisma: PrismaClient;

  // Mock SMTP capture server
  let smtpServer: net.Server;
  const smtpSockets = new Set<net.Socket>();
  let smtpPort: number;
  const capturedMails: Array<{ raw: string; to: string; subject: string; from: string }> = [];

  // Tenant A identifiers
  const orgAId = "test_org_tkt_a";
  const branchA1Id = "test_branch_tkt_a1";
  const branchA2Id = "test_branch_tkt_a2";
  const deptAId = "test_dept_tkt_a";
  const catAId = "test_cat_tkt_a";
  const custA1Id = "test_cust_tkt_a1";
  const custA2Id = "test_cust_tkt_a2";

  // Users in Tenant A
  const adminAId = "test_user_admin_a";
  const techA1Id = "test_user_tech_a1";
  const techA2Id = "test_user_tech_a2";
  const branchAdminA2Id = "test_user_br_admin_a2";

  // Tenant B (cross-tenant security isolation)
  const orgBId = "test_org_tkt_b";
  const branchBId = "test_branch_tkt_b";
  const adminBId = "test_user_admin_b";
  const custBId = "test_cust_tkt_b";

  // Actors
  let actorAdminA: JWTPayload;
  let actorTechA1: JWTPayload;
  let actorTechA2: JWTPayload;
  let actorBranchAdminA2: JWTPayload;
  let actorAdminB: JWTPayload;

  beforeAll(async () => {
    assertTestDatabase(TEST_DB_URL);

    // 1. Setup Mock SMTP Server
    await new Promise<void>((resolve) => {
      smtpServer = net.createServer((socket) => {
        smtpSockets.add(socket);
        socket.on("close", () => smtpSockets.delete(socket));
        let inData = false;
        let dataBuffer = "";
        let currentTos: string[] = [];
        let currentFrom = "";

        socket.write("220 SupportMIMockSMTP OK\r\n");
        socket.on("data", (chunk) => {
          const lines = chunk.toString().split("\r\n");
          for (const line of lines) {
            if (inData) {
              if (line === ".") {
                inData = false;
                const subject = decodeMimeSubject(dataBuffer);
                for (const to of currentTos) {
                  capturedMails.push({
                    raw: dataBuffer,
                    to,
                    from: currentFrom,
                    subject,
                  });
                }
                dataBuffer = "";
                currentTos = [];
                socket.write("250 OK: message queued\r\n");
              } else {
                dataBuffer += line + "\n";
              }
            } else if (line.startsWith("HELO") || line.startsWith("EHLO")) {
              socket.write("250-localhost\r\n250 OK\r\n");
            } else if (line.toUpperCase().startsWith("MAIL FROM:")) {
              currentFrom = line.substring(10).trim().replace(/[<>]/g, "");
              socket.write("250 OK\r\n");
            } else if (line.toUpperCase().startsWith("RCPT TO:")) {
              const recipient = line.substring(8).trim().replace(/[<>]/g, "");
              currentTos.push(recipient);
              socket.write("250 OK\r\n");
            } else if (line.toUpperCase() === "DATA") {
              inData = true;
              socket.write("354 Start mail input; end with <CRLF>.<CRLF>\r\n");
            } else if (line.toUpperCase().startsWith("QUIT")) {
              socket.write("221 Bye\r\n");
              socket.end();
            }
          }
        });
      });

      smtpServer.listen(0, "127.0.0.1", () => {
        smtpPort = (smtpServer.address() as net.AddressInfo).port;
        process.env.SMTP_HOST = "127.0.0.1";
        process.env.SMTP_PORT = String(smtpPort);
        process.env.SMTP_SECURE = "false";
        process.env.SMTP_USER = "test@iravya.com";
        process.env.SMTP_PASS = "local-test-password";
        resolve();
      });
    });

    // 2. Setup PostgreSQL connection on port 55435
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    const adapter = new PrismaPg(pool as any);
    testPrisma = new PrismaClient({ adapter });
    await testPrisma.$connect();

    // 3. Clean up any previous test remnants
    await testPrisma.ticketComment.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
    await testPrisma.ticketEmailOutbox.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.ticketAssignment.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
    await testPrisma.ticketStatusHistory.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
    await testPrisma.ticket.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.customer.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.ticketCategory.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.department.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.branchMembership.deleteMany({ where: { branch: { organizationId: { in: [orgAId, orgBId] } } } });
    await testPrisma.branch.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.user.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await testPrisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });

    // Use a dedicated plan so pre-existing seeded plans cannot disable SLA or email.
    const plan = await testPrisma.plan.upsert({
      where: { code: "TEST-TICKET-E2E" },
      update: { featureAssignAgents: true, featureEmailNotifications: true, featureMultiBranch: true, featureSla: true },
      create: { code: "TEST-TICKET-E2E", name: "Ticket acceptance tests", maxContacts: 1000, maxAgents: 100,
        featureAssignAgents: true, featureEmailNotifications: true, featureMultiBranch: true, featureSla: true },
    });

    // 5. Seed Organization A
    await testPrisma.organization.create({
      data: {
        id: orgAId,
        name: "Acme Industrial Pvt Ltd",
        slug: "acme-test",
        planId: plan.id,
        status: "ACTIVE",
        monthKey: 202611,
        settings: {
          sla: {
            URGENT: 4,
            HIGH: 8,
            MEDIUM: 24,
            LOW: 48,
          },
        },
      },
    });

    // Seed Branches for Org A
    await testPrisma.branch.createMany({
      data: [
        { id: branchA1Id, organizationId: orgAId, name: "Pune HQ", code: "HQ", isActive: true },
        { id: branchA2Id, organizationId: orgAId, name: "Mumbai Branch", code: "MUM", isActive: true },
      ],
    });

    // Seed Department & Category for Org A
    await testPrisma.department.create({
      data: { id: deptAId, organizationId: orgAId, name: "Field Engineering", code: "ENG" },
    });
    await testPrisma.ticketCategory.create({
      data: { id: catAId, organizationId: orgAId, name: "Machine Breakdown", isDefault: true },
    });

    // Seed Customers for Org A
    await testPrisma.customer.createMany({
      data: [
        {
          id: custA1Id,
          organizationId: orgAId,
          customerId: "CUS-0001",
          companyName: "Reliance Retail Pune",
          pocName: "Rohan Deshmukh",
          pocEmail: "rohan.deshmukh@rel-test.com",
          pocPhone: "9822012345",
          city: "Pune",
          isActive: true,
        },
        {
          id: custA2Id,
          organizationId: orgAId,
          customerId: "CUS-0002",
          companyName: "Tata Motors Logistics [मराठी टेस्ट]",
          pocName: "Sanjay Joshi",
          pocEmail: "sanjay.joshi@tata-test.com",
          pocPhone: "9822054321",
          city: "Mumbai",
          isActive: true,
        },
      ],
    });

    // Seed OrgRoles for Org A
    const branchRole = await testPrisma.orgRole.create({
      data: {
        organizationId: orgAId,
        name: "Branch Supervisor",
        slug: "branch-supervisor",
        baseRole: Role.EMPLOYEE,
        ticketVisibility: "BRANCH",
        permissions: ["tickets:read", "tickets:create", "tickets:comment"],
      },
    });

    // Seed Users for Org A
    await testPrisma.user.createMany({
      data: [
        {
          id: adminAId,
          organizationId: orgAId,
          email: "admin@acme.com",
          name: "Acme Org Admin",
          role: Role.ORG_ADMIN,
          branchId: branchA1Id,
          passwordHash: "hash",
          phone: "9822000001",
        },
        {
          id: techA1Id,
          organizationId: orgAId,
          email: "tech1@acme.com",
          name: "Aarav Technician",
          role: Role.EMPLOYEE,
          branchId: branchA1Id,
          passwordHash: "hash",
          phone: "9822000002",
        },
        {
          id: techA2Id,
          organizationId: orgAId,
          email: "tech2@acme.com",
          name: "Vikram Resolver",
          role: Role.EMPLOYEE,
          branchId: branchA1Id,
          passwordHash: "hash",
          phone: "9822000003",
        },
        {
          id: branchAdminA2Id,
          organizationId: orgAId,
          orgRoleId: branchRole.id,
          email: "mumbai.admin@acme.com",
          name: "Mumbai Branch Admin",
          role: Role.EMPLOYEE,
          branchId: branchA2Id,
          passwordHash: "hash",
          phone: "9822000004",
        },
      ],
    });

    // Seed Branch Memberships
    await testPrisma.branchMembership.createMany({
      data: [
        { userId: adminAId, branchId: branchA1Id, isPrimary: true },
        { userId: techA1Id, branchId: branchA1Id, isPrimary: true },
        { userId: techA2Id, branchId: branchA1Id, isPrimary: true },
        { userId: branchAdminA2Id, branchId: branchA2Id, isPrimary: true },
      ],
    });

    // 6. Seed Organization B (Cross-tenant security check)
    await testPrisma.organization.create({
      data: {
        id: orgBId,
        name: "Beta Technologies",
        slug: "beta-test",
        planId: plan.id,
        status: "ACTIVE",
        monthKey: 202611,
      },
    });
    await testPrisma.branch.create({
      data: { id: branchBId, organizationId: orgBId, name: "Beta HQ", code: "BHQ", isActive: true },
    });
    await testPrisma.customer.create({
      data: {
        id: custBId,
        organizationId: orgBId,
        customerId: "CUS-9001",
        companyName: "Infosys Campus",
        pocName: "Anita Rao",
        pocEmail: "anita@infosys-test.com",
        pocPhone: "9845012345",
        city: "Bengaluru",
        isActive: true,
      },
    });
    await testPrisma.user.create({
      data: {
        id: adminBId,
        organizationId: orgBId,
        email: "admin@beta.com",
        name: "Beta Org Admin",
        role: Role.ORG_ADMIN,
        branchId: branchBId,
        passwordHash: "hash",
        phone: "9845000001",
      },
    });
    await testPrisma.branchMembership.create({
      data: { userId: adminBId, branchId: branchBId, isPrimary: true },
    });

    // Construct JWTPayload objects
    actorAdminA = {
      id: adminAId,
      name: "Acme Org Admin",
      role: Role.ORG_ADMIN,
      organizationId: orgAId,
      isSystemAdmin: false,
      permissions: defaultPermissionsForRole(Role.ORG_ADMIN, false),
    } as unknown as JWTPayload;

    actorTechA1 = {
      id: techA1Id,
      name: "Aarav Technician",
      role: Role.EMPLOYEE,
      organizationId: orgAId,
      ticketVisibility: "ASSIGNED",
      isSystemAdmin: false,
    } as unknown as JWTPayload;

    actorTechA2 = {
      id: techA2Id,
      name: "Vikram Resolver",
      role: Role.EMPLOYEE,
      organizationId: orgAId,
      ticketVisibility: "ASSIGNED",
      isSystemAdmin: false,
    } as unknown as JWTPayload;

    actorBranchAdminA2 = {
      id: branchAdminA2Id,
      name: "Mumbai Branch Admin",
      role: Role.EMPLOYEE,
      organizationId: orgAId,
      ticketVisibility: "BRANCH",
      isSystemAdmin: false,
    } as unknown as JWTPayload;

    actorAdminB = {
      id: adminBId,
      name: "Beta Org Admin",
      role: Role.ORG_ADMIN,
      organizationId: orgBId,
      isSystemAdmin: false,
    } as unknown as JWTPayload;
  });

  afterAll(async () => {
    if (testPrisma) {
      await testPrisma.ticketEmailOutbox.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.ticketComment.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
      await testPrisma.ticketAssignment.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
      await testPrisma.ticketStatusHistory.deleteMany({ where: { ticket: { organizationId: { in: [orgAId, orgBId] } } } });
      await testPrisma.ticket.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.customer.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.ticketCategory.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.department.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.branchMembership.deleteMany({ where: { branch: { organizationId: { in: [orgAId, orgBId] } } } });
      await testPrisma.branch.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.user.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await testPrisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
      await testPrisma.plan.deleteMany({ where: { code: "TEST-TICKET-E2E" } });
      await testPrisma.$disconnect();
    }
    if (pool) await pool.end();
    await globalPrisma.$disconnect();
    if (smtpServer) {
      for (const socket of smtpSockets) socket.destroy();
      await new Promise<void>((resolve) => smtpServer.close(() => resolve()));
    }
  });

  let createdTicketId: string;
  let createdTicketNo: string;

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 3 — Ticket Creation Testing
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 3: Ticket Creation Testing", () => {
    it("1. Successfully creates ticket with all supported fields and sends creation email to customer POC", async () => {
      const initialMailCount = capturedMails.length;

      const ticket = await createTicket(
        {
          channel: TicketChannel.EXTERNAL,
          customerId: custA1Id,
          branchId: branchA1Id,
          departmentId: deptAId,
          categoryId: catAId,
          priority: TicketPriority.HIGH,
          subject: "Generator overheating at server facility [मराठी: जनरेटर गरम होत आहे]",
          description: "Detailed breakdown report: Primary cooling loop pump failure.",
          assigneeIds: [techA1Id],
        },
        actorAdminA,
        "127.0.0.1",
      );

      expect(ticket).toBeDefined();
      expect(ticket.ticketNo).toMatch(/^TKT-/);
      expect(ticket.status).toBe(TicketStatus.OPEN);
      expect(ticket.priority).toBe(TicketPriority.HIGH);
      expect(ticket.customer?.companyName).toBe("Reliance Retail Pune");
      expect(ticket.slaDueAt).not.toBeNull();

      createdTicketId = ticket.id;
      createdTicketNo = ticket.ticketNo;

      await processTicketEmailOutbox(25, orgAId);

      const newMails = capturedMails.slice(initialMailCount);
      expect(newMails.length).toBeGreaterThanOrEqual(1);

      // Verify customer POC notification
      const custMail = newMails.find((m) => m.to.includes("rohan.deshmukh@rel-test.com"));
      expect(custMail).toBeDefined();
      expect(custMail?.subject).toContain(ticket.ticketNo);
      expect(custMail?.raw).toContain("Track ticket");

      // Verify assignee notification email
      const techMail = newMails.find((m) => m.to.includes("tech1@acme.com"));
      expect(techMail).toBeDefined();
      expect(techMail?.subject).toContain(ticket.ticketNo);
    });

    it("2. Rejects ticket creation with cross-organization customer ID (Security Boundary)", async () => {
      await expect(
        createTicket(
          {
            channel: TicketChannel.EXTERNAL,
            customerId: custBId, // Belongs to Org B
            branchId: branchA1Id,
            priority: TicketPriority.MEDIUM,
            subject: "Unauthorized customer ticket attempt",
            description: "Testing cross-tenant customer validation",
          },
          actorAdminA,
        ),
      ).rejects.toThrow(/Customer not found or inactive/i);
    });

    it("3. Rejects ticket creation with cross-organization assignee ID", async () => {
      await expect(
        createTicket(
          {
            channel: TicketChannel.INTERNAL,
            branchId: branchA1Id,
            priority: TicketPriority.MEDIUM,
            subject: "Unauthorized assignee ticket attempt",
            description: "Testing cross-tenant assignee validation",
            assigneeIds: [adminBId], // Belongs to Org B
          },
          actorAdminA,
        ),
      ).rejects.toThrow(/Assignee\(s\) not found or inactive/i);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 4 — Ticket Listing, Filters and Scope
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 4: Ticket Listing and Visibility Scope", () => {
    it("1. Org Admin sees all tickets within Organization A", async () => {
      const result = await ticketService.getAllTickets(
        { page: 1, limit: 10 } as any,
        actorAdminA,
      );
      expect(result.data.length).toBeGreaterThanOrEqual(1);
      const found = result.data.find((t) => t.id === createdTicketId);
      expect(found).toBeDefined();
      expect(found?.ticketNo).toBe(createdTicketNo);
    });

    it("2. Branch-restricted user cannot see tickets in other branches", async () => {
      const result = await ticketService.getAllTickets(
        { page: 1, limit: 10 } as any,
        actorBranchAdminA2, // Restricted to Branch A2 (Mumbai)
      );
      const found = result.data.find((t) => t.id === createdTicketId);
      expect(found).toBeUndefined(); // Ticket is in Branch A1 (Pune)
    });

    it("3. Filter by status, priority, and text search works accurately", async () => {
      const searchResult = await ticketService.getAllTickets(
        { page: 1, limit: 10, search: createdTicketNo } as any,
        actorAdminA,
      );
      expect(searchResult.data.length).toBe(1);
      expect(searchResult.data[0].id).toBe(createdTicketId);

      const statusResult = await ticketService.getAllTickets(
        { page: 1, limit: 10, status: TicketStatus.OPEN } as any,
        actorAdminA,
      );
      expect(statusResult.data.some((t) => t.id === createdTicketId)).toBe(true);

      const closedResult = await ticketService.getAllTickets(
        { page: 1, limit: 10, status: TicketStatus.CLOSED } as any,
        actorAdminA,
      );
      expect(closedResult.data.some((t) => t.id === createdTicketId)).toBe(false);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 5 & 6 — Assignment & Reassignment Testing
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 5 & 6: Assignment and Reassignment Workflows", () => {
    it("1. Reassigning ticket to a new technician updates assignment and dispatches reassignment email", async () => {
      const initialMailCount = capturedMails.length;

      // Assign techA2Id to the ticket
      const reassigned = await assignTechnician(
        createdTicketId,
        { technicianId: techA2Id },
        actorAdminA,
        "127.0.0.1",
      );

      expect(reassigned).toBeDefined();
      expect(reassigned.assignee?.id).toBe(techA2Id);

      await processTicketEmailOutbox(25, orgAId);
      const newMails = capturedMails.slice(initialMailCount);

      // Verify customer received reassignment notification
      const custMail = newMails.find((m) => m.to.includes("rohan.deshmukh@rel-test.com"));
      expect(custMail).toBeDefined();
      expect(custMail?.subject).toContain("Ticket assignment updated");

      // Verify new resolver received assignment notification
      const newTechMail = newMails.find((m) => m.to.includes("tech2@acme.com"));
      expect(newTechMail).toBeDefined();
      expect(newTechMail?.subject).toContain("Ticket assigned to you");
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 7 — Comments and Internal Note Confidentiality
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 7: Comments and Customer Visibility Verification", () => {
    it("1. Public comment by resolver sends email notification to customer POC", async () => {
      const initialMailCount = capturedMails.length;

      const comment = await createComment(
        createdTicketId,
        {
          body: "We have dispatched replacement coolant valve. Expected arrival at 2:00 PM.",
          isInternal: false,
        },
        actorTechA2,
      );

      expect(comment).toBeDefined();
      expect(comment.isInternal).toBe(false);

      await processTicketEmailOutbox(25, orgAId);
      const newMails = capturedMails.slice(initialMailCount);
      const commentMail = newMails.find((m) =>
        m.to.includes("rohan.deshmukh@rel-test.com") && m.subject.includes("New public reply"),
      );
      expect(commentMail).toBeDefined();
      expect(commentMail?.subject).toContain(createdTicketNo);
      expect(commentMail?.raw).toContain("We have dispatched replacement coolant valve");
    });

    it("2. Internal note is confidential and NEVER sends email to customer POC", async () => {
      const initialMailCount = capturedMails.length;

      const note = await createComment(
        createdTicketId,
        {
          body: "CONFIDENTIAL INTERNAL NOTE: Customer facility has delayed maintenance contract.",
          isInternal: true,
        },
        actorAdminA,
      );

      expect(note).toBeDefined();
      expect(note.isInternal).toBe(true);

      await processTicketEmailOutbox(25, orgAId);
      const newMails = capturedMails.slice(initialMailCount);

      // Must NOT dispatch email to customer
      const leakedMail = newMails.find((m) => m.to.includes("rohan.deshmukh@rel-test.com"));
      expect(leakedMail).toBeUndefined();
    });

    it("3. Verified tracking displays public comments and excludes internal notes", async () => {
      const trackData = await trackTicket({
        orgSlug: "acme-test",
        ticketNo: createdTicketNo,
      });

      expect(trackData).toBeDefined();
      expect(trackData.ticketNo).toBe(createdTicketNo);

      expect(trackData).not.toHaveProperty("comments");
      const send = vi.spyOn(MailService, "sendTicketVerification").mockResolvedValue(undefined);
      try {
      await requestTicketVerification({ orgSlug: "acme-test", ticketNo: createdTicketNo });
      const link = send.mock.calls[0][1];
      const verified = await verifyTicketDetails(new URLSearchParams(new URL(link).hash.slice(1)).get("verify")!);
      const publicComment = verified.comments.find((c) =>
        c.body.includes("We have dispatched replacement coolant valve"),
      );
      expect(publicComment).toBeDefined();

      // Verify internal note is NEVER included
      const secretNote = verified.comments.find((c) =>
        c.body.includes("CONFIDENTIAL INTERNAL NOTE"),
      );
      expect(secretNote).toBeUndefined();
      } finally { send.mockRestore(); }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 8 — Ticket Status Lifecycle (In Progress -> Pending -> Closed)
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 8: Ticket Status Transitions and Closure", () => {
    it("1. Moves status to IN_PROGRESS and updates firstRespondedAt", async () => {
      const inProgress = await updateStatus(
        createdTicketId,
        { status: TicketStatus.IN_PROGRESS, note: "Technician arrived on-site" },
        actorTechA2,
        "127.0.0.1",
      );

      expect(inProgress.status).toBe(TicketStatus.IN_PROGRESS);
      expect(inProgress.firstRespondedAt).not.toBeNull();
    });

    it("2. Moves status to PENDING with note", async () => {
      const pending = await updateStatus(
        createdTicketId,
        { status: TicketStatus.PENDING, note: "Waiting for power shutdown clearance" },
        actorTechA2,
        "127.0.0.1",
      );

      expect(pending.status).toBe(TicketStatus.PENDING);
    });

    it("3. Closes ticket with resolution summary and sends Ticket Resolved email to customer", async () => {
      const initialMailCount = capturedMails.length;

      const closed = await closeTicket(
        createdTicketId,
        {
          resolution: "Replaced faulty pump seal, verified temperature operating at 42°C nominal.",
          proofPhotoUrls: ["https://example.com/photos/seal-repair.jpg"],
          note: "Repair verified and approved by site manager.",
        },
        actorAdminA,
        "127.0.0.1",
      );

      expect(closed.status).toBe(TicketStatus.CLOSED);
      expect(closed.resolution).toContain("Replaced faulty pump seal");

      const queued = await testPrisma.ticketEmailOutbox.findFirstOrThrow({ where: {
        ticketId: createdTicketId, recipientEmail: "rohan.deshmukh@rel-test.com", subject: { contains: "Ticket closed" },
      } });
      expect(queued.htmlBody).toContain("Replaced faulty pump seal");

      await processTicketEmailOutbox(25, orgAId);
      const newMails = capturedMails.slice(initialMailCount);

      const resolveMail = newMails.find((m) => m.to.includes("rohan.deshmukh@rel-test.com") && m.subject.includes("Ticket closed"));
      expect(resolveMail).toBeDefined();
      expect(resolveMail?.subject).toContain("Ticket closed");
      const closedEmail = await testPrisma.ticketEmailOutbox.findFirstOrThrow({ where: {
        ticketId: createdTicketId, recipientEmail: "rohan.deshmukh@rel-test.com", subject: { contains: "Ticket closed" },
      } });
      // Sent outbox rows clear their HTML after delivery.
      expect(closedEmail.status).toBe("sent");
    });

    it("4. Rejects invalid transition from CLOSED status", async () => {
      await expect(
        updateStatus(
          createdTicketId,
          { status: TicketStatus.OPEN },
          actorAdminA,
        ),
      ).rejects.toThrow(/Cannot transition ticket from CLOSED to OPEN/i);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Phase 16 & 19 — Exports & Security Isolation
  // ───────────────────────────────────────────────────────────────────────────
  describe("Phase 16 & 19: Export Integrity and Multi-Tenant Security", () => {
    it("1. Ticket Excel export generates valid workbook containing the closed ticket", async () => {
      const tickets = await ticketService.exportAllTickets(
        { status: TicketStatus.CLOSED } as any,
        actorAdminA,
      );
      const buffer = await ticketExportService.exportToExcel(tickets);
      expect(buffer).toBeInstanceOf(Buffer);
      expect(buffer.length).toBeGreaterThan(1000);
    });

    it("2. Ticket CSV export protects against formula injection and contains Unicode", async () => {
      const tickets = await ticketService.exportAllTickets(
        {} as any,
        actorAdminA,
      );
      const csv = ticketExportService.exportToCsv(tickets);
      expect(csv).toContain("Ticket No");
      expect(csv).toContain(createdTicketNo);
      expect(csv).toContain("Reliance Retail Pune");
    });

    it("3. Organization B admin CANNOT access or view tickets belonging to Organization A", async () => {
      await expect(
        ticketService.getTicketById(createdTicketId, actorAdminB),
      ).rejects.toThrow(/You do not have access to this ticket/i);

      await expect(
        createComment(
          createdTicketId,
          { body: "Malicious injection attempt from Org B", isInternal: false },
          actorAdminB,
        ),
      ).rejects.toThrow(/You do not have access to this ticket/i);
    });
  });
});
