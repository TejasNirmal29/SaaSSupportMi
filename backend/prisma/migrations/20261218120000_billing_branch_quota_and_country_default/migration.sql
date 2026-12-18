-- Existing billing countries are preserved. New organizations have no assumed tax jurisdiction.
ALTER TABLE "organizations" ALTER COLUMN "billingCountry" SET DEFAULT 'UNKNOWN';
-- NULL retains unlimited branches for existing plans.
ALTER TABLE "plans" ADD COLUMN "maxBranches" INTEGER;
-- Existing accounts should not see a new-signup welcome on their next login.
ALTER TABLE "users" ADD COLUMN "billingWelcomeSeenAt" TIMESTAMP(3);
UPDATE "users" SET "billingWelcomeSeenAt" = "createdAt";
CREATE TABLE "billing_requests" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'processing',
  "responseStatus" INTEGER,
  "response" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "billing_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "billing_requests_organizationId_fkey" FOREIGN KEY ("organizationId")
    REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "billing_requests_organizationId_key_key" ON "billing_requests"("organizationId", "key");
CREATE INDEX "billing_requests_organizationId_status_idx" ON "billing_requests"("organizationId", "status");
