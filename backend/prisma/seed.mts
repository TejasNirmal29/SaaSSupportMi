import {
  PrismaClient,
  Role,
  OrganizationStatus,
} from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import Bcrypt from "../src/lib/brcypt.mts";
import dotenv from "dotenv";
import { seedOrgCategories } from "../src/lib/orgCategorySeed.mts";
import { seedOrgRoles, seedOrgStructure, syncBuiltInRolePermissions } from "../src/lib/orgRoleSeed.mts";

/**
 * Seeds plans + bootstrap users from env (`.env.${NODE_ENV}`):
 *
 * | Portal              | Login path           | Env                          |
 * |---------------------|----------------------|------------------------------|
 * | Platform Super Admin| /auth/platform       | SA_L1_* or PLATFORM_SA_*     |
 * | Demo Org Admin      | /auth/org/demo       | SA_L2_* (org slug = "demo")  |
 *
 * Idempotent: re-running updates password/email/phone and repairs roles.
 */
const envFile = `.env.${process.env.NODE_ENV || "development"}`;
dotenv.config({ path: envFile });

const getRequiredEnv = (key: string): string => {
  const value = normalizeSeedEnv(key);
  if (!value) throw new Error(`${key} is required`);
  return value;
};

/** Trim whitespace, strip wrapping quotes, and remove stray CR/LF from CI secrets. */
function normalizeSeedEnv(key: string): string {
  const raw = process.env[key];
  if (raw == null) return "";
  return String(raw)
    .replace(/\r/g, "")
    .trim()
    .replace(/^["']|["']$/g, "");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: getRequiredEnv("DATABASE_URL"),
  }),
});

const PLANS = [
  {
    code: "BASIC",
    name: "Basic",
    description:
      "Essential ticketing features to efficiently manage and resolve internal support requests.",
    supportTier: "48h",
    sortOrder: 1,
    maxAgents: 10,
    maxOrgAdmins: 2,
    maxTicketsMonth: 250,
    maxContacts: 200,
    storageMb: 10240,
    monthlyPriceInr: 999,
    trialDays: 30,
    featureTicketing: true,
    featureAssignAgents: true,
    featureEmailNotifications: true,
    featureAuditLogs: false,
    featureRbac: true,
    featureReports: true,
    featureSla: false,
    featureMfa: true,
    featureMultiBranch: true,
    featureLiveChat: false,
    isActive: true,
    isPublic: true,
  },
  {
    code: "BUSINESS",
    name: "Business",
    description:
      "Enhanced automation, SLA management, and reporting for growing teams and multi-department support.",
    supportTier: "24h",
    sortOrder: 2,
    maxAgents: 50,
    maxOrgAdmins: 5,
    maxTicketsMonth: 1000,
    maxContacts: 500,
    storageMb: 25600,
    monthlyPriceInr: 2499,
    trialDays: 0,
    featureTicketing: true,
    featureAssignAgents: true,
    featureEmailNotifications: true,
    featureAuditLogs: true,
    featureRbac: true,
    featureReports: true,
    featureSla: true,
    featureMfa: true,
    featureMultiBranch: true,
    featureLiveChat: true,
    isActive: true,
    isPublic: true,
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    description:
      "A complete enterprise helpdesk solution with advanced workflows, analytics, integrations, and customization for large organizations.",
    supportTier: "8x5",
    sortOrder: 3,
    maxAgents: null,
    maxOrgAdmins: null,
    maxTicketsMonth: null,
    maxContacts: 1000,
    storageMb: null,
    monthlyPriceInr: 4999,
    trialDays: 0,
    featureTicketing: true,
    featureAssignAgents: true,
    featureEmailNotifications: true,
    featureAuditLogs: true,
    featureRbac: true,
    featureReports: true,
    featureSla: true,
    featureMfa: true,
    featureMultiBranch: true,
    featureLiveChat: true,
    isActive: true,
    isPublic: true,
  },
  {
    code: "CUSTOM",
    name: "Customize",
    description:
      "Customized plan for close associates and partners with zero pricing.",
    supportTier: "custom",
    sortOrder: 4,
    maxAgents: null,
    maxOrgAdmins: null,
    maxTicketsMonth: null,
    maxContacts: null,
    storageMb: null,
    monthlyPriceInr: 0,
    trialDays: 0,
    featureTicketing: true,
    featureAssignAgents: true,
    featureEmailNotifications: true,
    featureAuditLogs: true,
    featureRbac: true,
    featureReports: true,
    featureSla: true,
    featureMfa: true,
    featureMultiBranch: true,
    featureLiveChat: true,
    isActive: true,
    isPublic: false,
  },
];

const INR_YEARLY_BASE_PRICES: Record<string, number> = {
  BASIC: 9999,
  BUSINESS: 24999,
  ENTERPRISE: 49999,
  CUSTOM: 0,
};

/** Ensure demo org owner exists with ORG_ADMIN portal role (idempotent). */
async function upsertDemoOrgAdmin(
  organizationId: string,
  orgOwnerRoleId: string,
  mainBranchId?: string | null,
) {
  const email = getRequiredEnv("SA_L2_EMAIL").toLowerCase();
  const phone = getRequiredEnv("SA_L2_PHONE");
  const passwordHash = await Bcrypt.hashPassword(
    getRequiredEnv("SA_L2_PASSWORD"),
  );

  const existing = await prisma.user.findFirst({
    where: {
      organizationId,
      OR: [{ email }, { phone }],
    },
  });

  const adminData = {
    name: "Demo Org Admin",
    email,
    phone,
    passwordHash,
    role: Role.ORG_ADMIN,
    isSystemAdmin: true,
    superAdminLevel: "LEVEL_1" as const,
    isActive: true,
    orgRoleId: orgOwnerRoleId,
    organizationId,
    ...(mainBranchId ? { branchId: mainBranchId } : {}),
  };

  let userId: string;
  let created: boolean;
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: adminData,
    });
    userId = existing.id;
    created = false;
  } else {
    const user = await prisma.user.create({
      data: {
        ...adminData,
      },
    });
    userId = user.id;
    created = true;
  }

  if (mainBranchId) {
    await prisma.branchMembership.upsert({
      where: {
        userId_branchId: { userId, branchId: mainBranchId },
      },
      create: { userId, branchId: mainBranchId, isPrimary: true },
      update: { isPrimary: true },
    });
  }

  return { created, email };
}

async function main() {
  console.log("Seeding SaaS Support MI...\n");

  for (const plan of PLANS) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: { ...plan },
      create: plan,
    });
  }
  console.log("Plans seeded (Basic / Business / Enterprise / Customize)");

  // The currency-price migration backfills plans that already exist. On a fresh
  // database, however, migrations run before this seed creates those plans.
  // Keep the self-service INR prices available after every fresh seed.
  for (const code of ["BASIC", "BUSINESS", "ENTERPRISE", "CUSTOM"] as const) {
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code } });
    for (const [billingInterval, amount] of [
      ["monthly", plan.monthlyPriceInr],
      ["yearly", INR_YEARLY_BASE_PRICES[code]],
    ] as const) {
      await prisma.planPrice.upsert({
        where: {
          planId_billingInterval_currency: {
            planId: plan.id,
            billingInterval,
            currency: "INR",
          },
        },
        update: { amount, ...(billingInterval === "yearly" ? { razorpayPlanId: null } : {}) },
        create: {
          planId: plan.id,
          billingInterval,
          currency: "INR",
          amount,
        },
      });
    }
  }
  console.log("INR monthly and yearly prices seeded for Basic, Business, Enterprise, and Customize");

  const platformEmail = (
    normalizeSeedEnv("PLATFORM_SA_EMAIL") || getRequiredEnv("SA_L1_EMAIL")
  ).toLowerCase();
  const platformPhone =
    normalizeSeedEnv("PLATFORM_SA_PHONE") || getRequiredEnv("SA_L1_PHONE");
  const platformPassword =
    normalizeSeedEnv("PLATFORM_SA_PASSWORD") || getRequiredEnv("SA_L1_PASSWORD");

  const passwordHash = await Bcrypt.hashPassword(platformPassword);
  // Match by email or phone with no org — repair wrong role (ORG_ADMIN drift) instead of inserting duplicates.
  // Postgres UNIQUE (organizationId, email) allows multiple NULL organizationId rows.
  const existingPlatformCandidates = await prisma.user.findMany({
    where: {
      organizationId: null,
      OR: [{ email: platformEmail }, { phone: platformPhone }],
    },
    orderBy: { createdAt: "asc" },
  });

  const keep =
    existingPlatformCandidates.find((u) => u.role === Role.PLATFORM_SUPER_ADMIN) ??
    existingPlatformCandidates[0] ??
    null;

  if (keep) {
    await prisma.user.update({
      where: { id: keep.id },
      data: {
        name: "Platform Super Admin",
        email: platformEmail,
        phone: platformPhone,
        passwordHash,
        role: Role.PLATFORM_SUPER_ADMIN,
        isSystemAdmin: true,
        isActive: true,
        organizationId: null,
        orgRoleId: null,
        superAdminLevel: null,
      },
    });
    const duplicates = existingPlatformCandidates.filter((u) => u.id !== keep.id);
    if (duplicates.length) {
      await prisma.user.deleteMany({
        where: { id: { in: duplicates.map((u) => u.id) } },
      });
      console.log(
        `Platform SA repaired + removed ${duplicates.length} duplicate null-org user(s)`,
      );
    }
  } else {
    await prisma.user.create({
      data: {
        name: "Platform Super Admin",
        email: platformEmail,
        phone: platformPhone,
        passwordHash,
        role: Role.PLATFORM_SUPER_ADMIN,
        isSystemAdmin: true,
        isActive: true,
        organizationId: null,
      },
    });
  }
  console.log(`Platform SA seeded: ${platformEmail}`);

  // Backfill new permission keys (e.g. branches:*) onto built-in roles for every org
  const orgs = await prisma.organization.findMany({ select: { id: true, slug: true } });
  for (const org of orgs) {
    await prisma.$transaction(async (tx) => {
      await syncBuiltInRolePermissions(tx, org.id);
    });
  }
  if (orgs.length) {
    console.log(`Built-in role permissions synced for ${orgs.length} org(s)`);
  }

  const business = await prisma.plan.findUniqueOrThrow({
    where: { code: "BUSINESS" },
  });

  let demoOrg = await prisma.organization.findUnique({
    where: { slug: "demo" },
  });

  if (!demoOrg) {
    const now = new Date();
    demoOrg = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: "Demo Organization",
          slug: "demo",
          status: OrganizationStatus.ACTIVE,
          planId: business.id,
          monthKey: now.getUTCFullYear() * 100 + now.getUTCMonth() + 1,
          ticketCountMonth: 0,
        },
      });
      await seedOrgCategories(tx, org.id);
      const roleMap = await seedOrgRoles(tx, org.id);
      const structure = await seedOrgStructure(tx, org.id);

      const orgAdminHash = await Bcrypt.hashPassword(
        getRequiredEnv("SA_L2_PASSWORD"),
      );
      const admin = await tx.user.create({
        data: {
          name: "Demo Org Admin",
          email: getRequiredEnv("SA_L2_EMAIL").toLowerCase(),
          phone: getRequiredEnv("SA_L2_PHONE"),
          passwordHash: orgAdminHash,
          role: Role.ORG_ADMIN,
          isSystemAdmin: true,
          superAdminLevel: "LEVEL_1",
          isActive: true,
          organizationId: org.id,
          orgRoleId: roleMap["org-owner"],
          branchId: structure.branchId,
        },
      });
      await tx.branchMembership.create({
        data: {
          userId: admin.id,
          branchId: structure.branchId,
          isPrimary: true,
        },
      });
      return org;
    });
    console.log(
      `Demo org created (slug=demo, main branch=HQ). Org Admin: ${getRequiredEnv("SA_L2_EMAIL")}`,
    );
  } else {
    // Keep demo org on Business + ACTIVE
    await prisma.organization.update({
      where: { id: demoOrg.id },
      data: {
        status: OrganizationStatus.ACTIVE,
        planId: business.id,
      },
    });

    const roleCount = await prisma.orgRole.count({
      where: { organizationId: demoOrg.id },
    });
    let orgOwnerRoleId: string | null = null;

    if (roleCount === 0) {
      await prisma.$transaction(async (tx) => {
        const roleMap = await seedOrgRoles(tx, demoOrg!.id);
        orgOwnerRoleId = roleMap["org-owner"];
      });
      console.log("Demo org roles backfilled");
    } else {
      const owner = await prisma.orgRole.findUnique({
        where: {
          organizationId_slug: {
            organizationId: demoOrg.id,
            slug: "org-owner",
          },
        },
        select: { id: true },
      });
      orgOwnerRoleId = owner?.id ?? null;
    }

    // Idempotent catalog backfill (upserts inside seedOrgCategories)
    await prisma.$transaction(async (tx) => {
      await seedOrgCategories(tx, demoOrg!.id);
    });

    const deptCount = await prisma.department.count({
      where: { organizationId: demoOrg.id },
    });
    if (deptCount === 0) {
      await prisma.$transaction(async (tx) => {
        await seedOrgStructure(tx, demoOrg!.id);
      });
      console.log("Demo org department + branch backfilled");
    } else {
      const branchCount = await prisma.branch.count({
        where: { organizationId: demoOrg.id },
      });
      if (branchCount === 0) {
        await prisma.branch.create({
          data: {
            organizationId: demoOrg.id,
            name: "Head Office",
            code: "HQ",
            isActive: true,
          },
        });
        console.log("Demo org HQ branch backfilled");
      }
    }

    if (!orgOwnerRoleId) {
      throw new Error(
        'Demo org is missing built-in "org-owner" role — cannot seed Org Admin',
      );
    }

    const mainBranch =
      (await prisma.branch.findFirst({
        where: { organizationId: demoOrg.id, code: "HQ" },
        select: { id: true },
      })) ??
      (await prisma.branch.findFirst({
        where: { organizationId: demoOrg.id, isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      }));

    const { created, email } = await upsertDemoOrgAdmin(
      demoOrg.id,
      orgOwnerRoleId,
      mainBranch?.id ?? null,
    );
    console.log(
      created
        ? `Demo Org Admin created: ${email}`
        : `Demo Org Admin repaired (ORG_ADMIN + org-owner): ${email}`,
    );
  }

  console.log("\nSeeding completed.\n");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
