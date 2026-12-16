import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";

// This seed targets one local development organization. It never resets data or sends mail.
dotenv.config({ path: ".env.development", override: true, quiet: true });
const target = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.pathname !== "/support" || (target.port || "5432") !== "5432") {
  throw new Error("Refusing to seed anything except the local support database on port 5432");
}
const { prisma, pool } = await import("../src/lib/prisma.mts");
const email = "rupesh.iravya@gmail.com";
const apply = process.argv.includes("--apply");

try {
  const identity = await pool.query("SELECT current_database() AS db, inet_server_port() AS port");
  if (identity.rows[0]?.db !== "support" || identity.rows[0]?.port !== 5432) {
    throw new Error("Unexpected database identity");
  }
  const users = await prisma.user.findMany({
    where: { email: { equals: email, mode: "insensitive" }, isActive: true },
    select: { id: true, organizationId: true, branchId: true, role: true },
  });
  if (users.length !== 1 || !users[0].organizationId || users[0].role !== "ORG_ADMIN") {
    throw new Error("Expected one active organization admin for the requested account");
  }
  const owner = users[0];
  const organizationId = owner.organizationId!;
  const org = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!org || org.slug !== "tanishq" || !owner.branchId) throw new Error("Unexpected organization or missing primary branch");
  if (!apply) {
    console.log("Dry run", { database: "support", organization: org.name, seed: "local-dashboard-v1" });
  } else {
    const passwordHash = await bcrypt.hash(randomBytes(48).toString("base64url"), 10);
    const now = Date.now();
    const result = await prisma.$transaction(async tx => {
      const settings = org.settings as Record<string, any>;
      if (!settings || Array.isArray(settings) || typeof settings !== "object") throw new Error("Unexpected settings format");
      const ticketsSettings = settings.tickets ?? {};
      await tx.organization.update({ where: { id: organizationId }, data: {
        settings: { ...settings, tickets: { ...ticketsSettings, externalVendor: {
          ...ticketsSettings.externalVendor, enabled: true,
        } } },
      } });
      const branches = [{ id: owner.branchId! }];
      for (const [name, code] of [["Local Demo Pune", "LD-PUN"], ["Local Demo Mumbai", "LD-MUM"]]) {
        branches.push(await tx.branch.upsert({
          where: { organizationId_name: { organizationId, name } }, update: {},
          create: { organizationId, name, code }, select: { id: true },
        }));
      }
      for (const name of ["Local Demo Facilities", "Local Demo Service Desk"]) {
        await tx.department.upsert({
          where: { organizationId_name: { organizationId, name } }, update: {},
          create: { organizationId, name }, select: { id: true },
        });
      }
      const departments = await tx.department.findMany({ where: { organizationId }, select: { id: true }, orderBy: { name: "asc" } });
      const staff = [];
      for (const [i, name] of ["Asha Mehta", "Neel Shah", "Priya Rao", "Arjun Patel"].entries()) {
        const staffEmail = `local-demo-staff-${i + 1}@supportmi.example.test`;
        const user = await tx.user.upsert({
          where: { organizationId_email: { organizationId, email: staffEmail } }, update: {},
          create: { organizationId, name: `[Demo] ${name}`, email: staffEmail,
            phone: `90000009${String(i + 1).padStart(2, "0")}`, passwordHash, role: "EMPLOYEE",
            branchId: branches[i % branches.length].id, departmentId: departments[i % departments.length].id },
        });
        await tx.branchMembership.upsert({
          where: { userId_branchId: { userId: user.id, branchId: user.branchId! } }, update: {},
          create: { userId: user.id, branchId: user.branchId!, isPrimary: true },
        });
        staff.push(user);
      }
      const customers = [];
      for (const [i, company] of ["Retail North", "Retail South", "Design Studio", "Gem Logistics",
        "Store Operations", "Finishing Works", "Regional Sales", "Quality Services"].entries()) {
        const customerId = `LOCAL-DEMO-C-${i + 1}`;
        customers.push(await tx.customer.upsert({
          where: { organizationId_customerId: { organizationId, customerId } }, update: {},
          create: { organizationId, customerId, companyName: `[Demo] ${company}`, pocName: "Demo Contact",
            pocPhone: `90000008${String(i + 1).padStart(2, "0")}`,
            pocEmail: `customer-${i + 1}@supportmi.example.test`, city: i % 2 ? "Mumbai" : "Pune" },
        }));
      }
      const vendors = [];
      for (const [i, name] of ["CCTV Services", "Climate Systems", "Network Services", "Electrical Works", "Legacy Maintenance"].entries()) {
        const code = `LOCAL-DEMO-V-${i + 1}`;
        const vendor = await tx.vendor.upsert({
          where: { organizationId_code: { organizationId, code } }, update: {},
          create: { organizationId, code, name: `[Demo] ${name}`, contactPerson: "Demo Coordinator",
            email: `vendor-${i + 1}@supportmi.example.test`, serviceCategories: [name], isActive: i < 4 },
        });
        await tx.vendorContact.upsert({
          where: { vendorId_email: { vendorId: vendor.id, email: vendor.email } }, update: {},
          create: { vendorId: vendor.id, email: vendor.email, name: "Demo Coordinator", isPrimary: true },
        });
        vendors.push(vendor);
      }
      const categories = await tx.ticketCategory.findMany({ where: { organizationId }, orderBy: { sortOrder: "asc" } });
      const subjects = ["Camera connectivity", "Air conditioning repair", "Network access", "Lighting inspection",
        "Workstation setup", "Printer maintenance", "Access control", "Service request"];
      const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
      const statuses = ["OPEN", "IN_PROGRESS", "PENDING", "CLOSED", "CLOSED"] as const;
      const workStatuses = ["ASSIGNED", "ACCEPTED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "ON_HOLD"] as const;
      let created = 0;
      for (let i = 0; i < 56; i++) {
        const key = `local-dashboard-v1-${String(i + 1).padStart(3, "0")}`;
        const existing = await tx.ticket.findUnique({ where: {
          organizationId_createRequestKey: { organizationId, createRequestKey: key },
        }, select: { id: true } });
        if (existing) continue;
        const createdAt = new Date(now - (i < 40 ? i * 17 + 2 : (i - 39) * 8) * 3600000);
        const vendorFlow = i >= 40 || i % 3 === 0;
        const approval = vendorFlow && (i >= 40 ? i % 6 === 0 : i % 9 === 0);
        const status = approval ? "PENDING" : statuses[i % statuses.length];
        const priority = priorities[i % priorities.length];
        const hours = { LOW: 72, MEDIUM: 24, HIGH: 8, URGENT: 4 }[priority];
        const closedAt = status === "CLOSED" ? new Date(createdAt.getTime() + (i % 4 + 1) * 3600000) : null;
        const branchId = branches[i % branches.length].id;
        const assignee = staff[i % staff.length];
        const vendor = vendors[!approval && status === "CLOSED" && i % 2 === 0 ? 4 : i % 4];
        const ticket = await tx.ticket.create({ data: {
          organizationId, branchId, ticketNo: `TKT-LOCAL-DEMO-${String(i + 1).padStart(3, "0")}`,
          createRequestKey: key, subject: `[Demo] ${subjects[i % subjects.length]}`,
          description: "Local sample ticket for dashboard, SLA and vendor reporting verification.",
          channel: !vendorFlow && i % 3 === 1 ? "EXTERNAL" : "INTERNAL",
          customerId: !vendorFlow && i % 3 === 1 ? customers[i % customers.length].id : null,
          categoryId: categories.length ? categories[i % categories.length].id : null,
          departmentId: departments[i % departments.length].id, assigneeId: assignee.id,
          createdByUserId: owner.id, requestedByUserId: owner.id, source: "WEB", status, priority,
          createdAt, updatedAt: closedAt ?? createdAt, closedAt,
          slaDueAt: new Date(createdAt.getTime() + hours * 3600000),
          firstRespondedAt: status === "OPEN" ? null : new Date(createdAt.getTime() + 1800000),
          fulfillmentType: vendorFlow ? "EXTERNAL_VENDOR" : "INTERNAL_TEAM",
          vendorWorkStatus: vendorFlow && !approval ? closedAt ? "COMPLETED_PENDING_CLOSURE" : workStatuses[i % 5] : null,
          approvalStatus: approval ? "PENDING_APPROVAL" : "NONE",
          resolution: closedAt ? "Local demo resolution completed." : null,
        } });
        await tx.ticketAssignment.create({ data: { ticketId: ticket.id, assigneeId: assignee.id, assignedById: owner.id, assignedAt: createdAt } });
        await tx.ticketStatusHistory.create({ data: { ticketId: ticket.id, toStatus: "OPEN",
          actorId: owner.id, actorName: "[Demo] Requester", actorType: "USER", changedAt: createdAt } });
        if (status !== "OPEN") await tx.ticketStatusHistory.create({ data: { ticketId: ticket.id,
          fromStatus: "OPEN", toStatus: status, actorId: assignee.id, actorName: assignee.name,
          actorType: "USER", changedAt: closedAt ?? new Date(createdAt.getTime() + 1800000) } });
        await tx.ticketComment.create({ data: { ticketId: ticket.id, authorId: assignee.id,
          authorName: assignee.name, body: "[Demo] Reviewing the reported issue.", createdAt: createdAt } });
        if (vendorFlow && approval) {
          await tx.ticketApproval.create({ data: { organizationId, ticketId: ticket.id, branchId, vendorId: vendor.id,
            requestedByUserId: owner.id, requestedAt: createdAt, status: "PENDING_APPROVAL" } });
        } else if (vendorFlow) {
          await tx.ticketVendorAssignment.create({ data: { organizationId, ticketId: ticket.id, vendorId: vendor.id,
            assignedAt: createdAt, assignedByUserId: owner.id, workStatus: closedAt ? "COMPLETED_PENDING_CLOSURE" : workStatuses[i % 5],
            isActive: !closedAt, completedAt: closedAt, revokedAt: closedAt, recipientEmails: [vendor.email] } });
        }
        if (i < 16 || i >= 52) await tx.notification.create({ data: { organizationId, recipientId: owner.id,
          type: closedAt ? "TICKET_CLOSED" : approval ? "VENDOR_APPROVAL_REQUESTED" : "TICKET_CREATED",
          title: closedAt ? "Ticket closed" : approval ? "Vendor approval requested" : "New ticket",
          body: `[Demo] ${ticket.ticketNo} · ${ticket.subject}`, entityType: "ticket", entityId: ticket.id,
          eventKey: `local-dashboard-v1-${organizationId}-${i}`, isRead: i % 3 === 0, createdAt } });
        created++;
      }
      return { branches: branches.length, departments: departments.length, staff: staff.length,
        customers: customers.length, vendors: vendors.length, ticketsCreated: created };
    }, { timeout: 120000, maxWait: 10000 });
    console.log("Local dashboard seed complete", result);
  }
} finally {
  await prisma.$disconnect();
  await pool.end();
}
