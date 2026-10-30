ALTER TABLE "plans"
  ADD COLUMN "monthlyPriceInr" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "trialDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "razorpayPlanId" TEXT;

CREATE UNIQUE INDEX "plans_razorpayPlanId_key" ON "plans"("razorpayPlanId");

UPDATE "plans" SET "monthlyPriceInr" = 999, "trialDays" = 30 WHERE "code" = 'BASIC';
UPDATE "plans" SET "monthlyPriceInr" = 2499 WHERE "code" = 'BUSINESS';
UPDATE "plans" SET "monthlyPriceInr" = 4999 WHERE "code" = 'ENTERPRISE';

CREATE TABLE "organization_subscriptions" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "razorpaySubscriptionId" TEXT NOT NULL,
  "razorpayPlanId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'created',
  "trialEndsAt" TIMESTAMP(3),
  "currentStart" TIMESTAMP(3),
  "currentEnd" TIMESTAMP(3),
  "cancelAtCycleEnd" BOOLEAN NOT NULL DEFAULT false,
  "lastPaymentId" TEXT,
  "checkoutExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organization_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_subscriptions_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_subscriptions_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "organization_subscriptions_razorpaySubscriptionId_key"
  ON "organization_subscriptions"("razorpaySubscriptionId");
CREATE INDEX "organization_subscriptions_organizationId_createdAt_idx"
  ON "organization_subscriptions"("organizationId", "createdAt");
CREATE INDEX "organization_subscriptions_status_currentEnd_idx"
  ON "organization_subscriptions"("status", "currentEnd");

CREATE TABLE "razorpay_webhook_events" (
  "id" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "razorpay_webhook_events_pkey" PRIMARY KEY ("id")
);
