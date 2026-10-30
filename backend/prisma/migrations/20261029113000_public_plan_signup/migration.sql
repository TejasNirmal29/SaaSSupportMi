CREATE TABLE "pending_organization_signups" (
  "id" TEXT NOT NULL,
  "organizationName" TEXT NOT NULL,
  "organizationSlug" TEXT NOT NULL,
  "adminName" TEXT NOT NULL,
  "adminEmail" TEXT NOT NULL,
  "adminPhone" TEXT NOT NULL,
  "passwordHash" TEXT,
  "planId" TEXT NOT NULL,
  "razorpayPlanId" TEXT NOT NULL,
  "razorpaySubscriptionId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "organizationId" TEXT,
  "trialEndsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pending_organization_signups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pending_organization_signups_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "pending_organization_signups_razorpaySubscriptionId_key"
  ON "pending_organization_signups"("razorpaySubscriptionId");
CREATE INDEX "pending_organization_signups_adminEmail_status_idx"
  ON "pending_organization_signups"("adminEmail", "status");
CREATE INDEX "pending_organization_signups_organizationSlug_status_idx"
  ON "pending_organization_signups"("organizationSlug", "status");
