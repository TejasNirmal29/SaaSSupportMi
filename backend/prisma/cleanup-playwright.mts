import { PrismaClient } from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertTestDatabase } from "../src/lib/test-safety-guard.mts";

const databaseUrl = process.env.TEST_DATABASE_URL;
assertTestDatabase(databaseUrl);
if (!databaseUrl || process.env.DATABASE_URL !== databaseUrl) {
  throw new Error("[TEST PREFLIGHT] Playwright cleanup requires the same isolated test database URL.");
}
const slug = process.env.E2E_ORG_SLUG;
if (!slug) {
  console.log("No Playwright organization fixture was created; cleanup skipped.");
  process.exit(0);
}
if (!slug.startsWith("ci-e2e-")) throw new Error("Refusing to clean a non-CI Playwright organization.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
try {
  const organization = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  if (!organization) {
    console.log("No run-scoped Playwright organization fixture was found.");
  } else {
    await prisma.$transaction(async (tx) => {
      const orgId = organization.id;
      await tx.ticketComment.deleteMany({ where: { ticket: { organizationId: orgId } } });
      await tx.ticketAssignment.deleteMany({ where: { ticket: { organizationId: orgId } } });
      await tx.ticketStatusHistory.deleteMany({ where: { ticket: { organizationId: orgId } } });
      await tx.ticket.deleteMany({ where: { organizationId: orgId } });
      await tx.customer.deleteMany({ where: { organizationId: orgId } });
      await tx.ticketCategory.deleteMany({ where: { organizationId: orgId } });
      await tx.department.deleteMany({ where: { organizationId: orgId } });
      await tx.branchMembership.deleteMany({ where: { branch: { organizationId: orgId } } });
      await tx.branch.deleteMany({ where: { organizationId: orgId } });
      await tx.user.deleteMany({ where: { organizationId: orgId } });
      await tx.organization.delete({ where: { id: orgId } });
    });
    console.log("Removed the run-scoped Playwright organization fixture.");
  }
} finally {
  await prisma.$disconnect();
}
