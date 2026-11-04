-- Move plan ticket limits and organization usage from annual to monthly quotas.
ALTER TABLE "plans" RENAME COLUMN "maxTicketsYear" TO "maxTicketsMonth";
ALTER TABLE "organizations" RENAME COLUMN "ticketCountYear" TO "ticketCountMonth";
ALTER TABLE "organizations" RENAME COLUMN "yearKey" TO "monthKey";

-- Add explicit entitlements for the advertised branch and live chat features.
ALTER TABLE "plans"
  ADD COLUMN "featureMultiBranch" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "featureLiveChat" BOOLEAN NOT NULL DEFAULT false;

-- Seed the advertised limits while preserving customer and storage quotas.
UPDATE "plans"
SET "maxAgents" = 10,
    "maxTicketsMonth" = 250,
    "featureReports" = true,
    "featureAuditLogs" = false,
    "featureMultiBranch" = true,
    "featureLiveChat" = false,
    "featureMfa" = true
WHERE "code" = 'BASIC';

UPDATE "plans"
SET "maxAgents" = 50,
    "maxTicketsMonth" = 1000,
    "featureMultiBranch" = true,
    "featureLiveChat" = true,
    "featureMfa" = true
WHERE "code" = 'BUSINESS';

UPDATE "plans"
SET "maxAgents" = NULL,
    "maxTicketsMonth" = NULL,
    "featureMultiBranch" = true,
    "featureLiveChat" = true,
    "featureMfa" = true
WHERE "code" = 'ENTERPRISE';

-- Reset the counter to the current UTC month and backfill tickets created in it.
UPDATE "organizations" AS org
SET "monthKey" = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYYMM')::INTEGER,
    "ticketCountMonth" = (
      SELECT COUNT(*)::INTEGER
      FROM "tickets" AS ticket
      WHERE ticket."organizationId" = org."id"
        AND ticket."createdAt" >= date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        AND ticket."createdAt" < date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 month'
    );
