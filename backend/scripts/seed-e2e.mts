import { getIntegrationTestDatabaseUrl } from "../src/lib/integrationTestDatabase.mts";

// Never seed an application database. The CI database is a disposable local service.
if (process.env.NODE_ENV !== "test" || process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) {
  throw new Error("E2E seeding requires NODE_ENV=test and the explicit isolated test database.");
}

const { prisma } = await import("../src/lib/prisma.mts");
await prisma.plan.upsert({
  where: { code: "E2E" },
  update: {},
  create: {
    code: "E2E", name: "E2E", featureReports: true, featureSla: true,
    featureMfa: true, featureMultiBranch: true,
  },
});
// The existing demo seed supplies the admin, branch employee and vendor fixtures.
await import("../prisma/seed-igi-demo.mts");
