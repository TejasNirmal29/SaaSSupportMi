import "dotenv/config";
import bcrypt from "bcrypt";
import { prisma } from "../src/lib/prisma.mts";
import { P } from "../src/lib/permissions.mts";

async function main() {
  const plan = await prisma.plan.findFirst({ orderBy: { sortOrder: "asc" } });
  if (!plan) throw new Error("No Plan found in database");

  const passwordHash = await bcrypt.hash("Demo@12345", 10);

  const org = await prisma.organization.upsert({
    where: { slug: "igi-demo" },
    update: {
      name: "IGI — Development Demo",
      status: "ACTIVE",
      isNew: false,
      settings: {
        tickets: {
          externalVendor: {
            enabled: true,
            requireBranchHeadApproval: true,
            accessValidityDays: 7,
            requireEvidenceOnCompletion: false,
          },
        },
      },
    },
    create: {
      name: "IGI — Development Demo",
      slug: "igi-demo",
      planId: plan.id,
      status: "ACTIVE",
      isNew: false,
      monthKey: 202612,
      settings: {
        tickets: {
          externalVendor: {
            enabled: true,
            requireBranchHeadApproval: true,
            accessValidityDays: 7,
            requireEvidenceOnCompletion: false,
          },
        },
      },
    },
  });

  const pune = await prisma.branch.upsert({
    where: { organizationId_name: { organizationId: org.id, name: "Pune Branch" } },
    update: { code: "PUN", address: "Hinjewadi Phase 2, Pune 411057", isActive: true },
    create: { organizationId: org.id, name: "Pune Branch", code: "PUN", address: "Hinjewadi Phase 2, Pune 411057" },
  });

  const mumbai = await prisma.branch.upsert({
    where: { organizationId_name: { organizationId: org.id, name: "Mumbai Branch" } },
    update: { code: "MUM", address: "Andheri East, Mumbai 400069", isActive: true },
    create: { organizationId: org.id, name: "Mumbai Branch", code: "MUM", address: "Andheri East, Mumbai 400069" },
  });

  const branchRepRole = await prisma.orgRole.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: "branch-rep" } },
    update: {},
    create: {
      organizationId: org.id,
      name: "Branch Representative",
      slug: "branch-rep",
      baseRole: "EMPLOYEE",
      ticketVisibility: "BRANCH",
      permissions: [P.TICKETS_READ, P.TICKETS_CREATE, P.TICKETS_COMMENT, P.TICKETS_ATTACHMENT, P.TICKETS_ASSIGN_VENDOR, P.VENDORS_READ],
    },
  });

  const branchHeadRole = await prisma.orgRole.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: "branch-head" } },
    update: {},
    create: {
      organizationId: org.id,
      name: "Branch Head",
      slug: "branch-head",
      baseRole: "EMPLOYEE",
      ticketVisibility: "BRANCH",
      permissions: [
        P.TICKETS_READ, P.TICKETS_CREATE, P.TICKETS_UPDATE, P.TICKETS_CLOSE, P.TICKETS_REOPEN,
        P.TICKETS_COMMENT, P.TICKETS_ATTACHMENT, P.TICKETS_ASSIGN_VENDOR, P.TICKETS_APPROVE_VENDOR, P.VENDORS_READ,
      ],
    },
  });

  const securityRole = await prisma.orgRole.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: "security-team" } },
    update: {},
    create: {
      organizationId: org.id,
      name: "Security/Surveillance Team",
      slug: "security-team",
      baseRole: "EMPLOYEE",
      ticketVisibility: "ORGANIZATION",
      permissions: [P.TICKETS_READ, P.TICKETS_HISTORY, P.REPORTS_READ, P.SLA_READ, P.VENDORS_READ],
    },
  });

  const upsertUser = async (data: {
    name: string;
    email: string;
    phone: string;
    role: "ORG_ADMIN" | "EMPLOYEE";
    isSystemAdmin?: boolean;
    orgRoleId?: string;
    branchId: string;
  }) => {
    const u = await prisma.user.upsert({
      where: { organizationId_email: { organizationId: org.id, email: data.email } },
      update: { name: data.name, passwordHash, isActive: true, branchId: data.branchId, orgRoleId: data.orgRoleId ?? null },
      create: {
        organizationId: org.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        passwordHash,
        role: data.role,
        isSystemAdmin: data.isSystemAdmin ?? false,
        orgRoleId: data.orgRoleId ?? null,
        branchId: data.branchId,
      },
    });
    await prisma.branchMembership.upsert({
      where: { userId_branchId: { userId: u.id, branchId: data.branchId } },
      update: { isPrimary: true },
      create: { userId: u.id, branchId: data.branchId, isPrimary: true },
    });
    return u;
  };

  await upsertUser({ name: "IGI Org Admin", email: "admin@igi-demo.local", phone: "9000000001", role: "ORG_ADMIN", isSystemAdmin: true, branchId: pune.id });
  await prisma.user.updateMany({
    where: { organizationId: org.id, email: "admin@igi-demo.local" },
    data: { createdAt: new Date(Date.now() - 72 * 60 * 60 * 1000) },
  });
  await upsertUser({ name: "Pune Branch Rep", email: "pune.rep@igi-demo.local", phone: "9000000002", role: "EMPLOYEE", orgRoleId: branchRepRole.id, branchId: pune.id });
  const puneHead = await upsertUser({ name: "Pune Branch Head", email: "pune.head@igi-demo.local", phone: "9000000003", role: "EMPLOYEE", orgRoleId: branchHeadRole.id, branchId: pune.id });
  await upsertUser({ name: "Mumbai Branch Rep", email: "mumbai.rep@igi-demo.local", phone: "9000000004", role: "EMPLOYEE", orgRoleId: branchRepRole.id, branchId: mumbai.id });
  const mumbaiHead = await upsertUser({ name: "Mumbai Branch Head", email: "mumbai.head@igi-demo.local", phone: "9000000005", role: "EMPLOYEE", orgRoleId: branchHeadRole.id, branchId: mumbai.id });
  await upsertUser({ name: "Security Surveillance Lead", email: "security@igi-demo.local", phone: "9000000006", role: "EMPLOYEE", orgRoleId: securityRole.id, branchId: pune.id });

  await prisma.branch.update({ where: { id: pune.id }, data: { managerId: puneHead.id } });
  await prisma.branch.update({ where: { id: mumbai.id }, data: { managerId: mumbaiHead.id } });

  const v1 = await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "VND-CCTV" } },
    update: { isActive: true },
    create: {
      organizationId: org.id,
      name: "Apex CCTV & Security Systems",
      code: "VND-CCTV",
      contactPerson: "Vikram Joshi",
      email: "helpdesk.cctv@igi-demo.local",
      additionalEmails: ["coordinator.cctv@igi-demo.local", "tech.cctv@igi-demo.local", "mgmt.cctv@igi-demo.local"],
      phone: "9820011223",
      address: "Baner Road, Pune",
      serviceCategories: ["CCTV", "Access Control"],
      contacts: { create: [
        { name: "Vikram Joshi", email: "helpdesk.cctv@igi-demo.local", isPrimary: true },
        ...["coordinator", "tech", "mgmt"].map(name => ({ name, email: `${name}.cctv@igi-demo.local` })),
      ] },
    },
  });

  await prisma.vendor.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "VND-HVAC" } },
    update: { isActive: true },
    create: {
      organizationId: org.id,
      name: "CoolTech HVAC Solutions",
      code: "VND-HVAC",
      contactPerson: "Anita Desai",
      email: "helpdesk.hvac@igi-demo.local",
      additionalEmails: ["tech.hvac@igi-demo.local"],
      phone: "9820044556",
      address: "Viman Nagar, Pune",
      serviceCategories: ["HVAC", "Electrical"],
      contacts: { create: [
        { name: "Anita Desai", email: "helpdesk.hvac@igi-demo.local", isPrimary: true },
        { name: "tech", email: "tech.hvac@igi-demo.local" },
      ] },
    },
  });

  console.log("Seeded IGI — Development Demo:", { orgId: org.id, puneId: pune.id, mumbaiId: mumbai.id, vendorId: v1.id });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
