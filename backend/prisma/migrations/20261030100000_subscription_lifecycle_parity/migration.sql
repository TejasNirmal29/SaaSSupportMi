ALTER TABLE "organization_subscriptions"
  ADD COLUMN "paymentMethod" TEXT,
  ADD COLUMN "cardLast4" TEXT,
  ADD COLUMN "cardNetwork" TEXT,
  ADD COLUMN "lastWebhookAt" TIMESTAMP(3);

CREATE TABLE "organization_billing_operations" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "sourceSubscriptionId" TEXT,
  "targetPlanId" TEXT,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "billingInterval" TEXT NOT NULL DEFAULT 'monthly',
  "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "startAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "razorpaySubscriptionId" TEXT,
  "razorpayPlanId" TEXT,
  "razorpayOrderId" TEXT,
  "paymentId" TEXT,
  "lastWebhookAt" TIMESTAMP(3),
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organization_billing_operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_billing_operations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_billing_operations_targetPlanId_fkey" FOREIGN KEY ("targetPlanId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "organization_billing_operations_razorpaySubscriptionId_key" ON "organization_billing_operations"("razorpaySubscriptionId");
CREATE UNIQUE INDEX "organization_billing_operations_razorpayOrderId_key" ON "organization_billing_operations"("razorpayOrderId");
CREATE INDEX "organization_billing_operations_organizationId_operation_status_idx" ON "organization_billing_operations"("organizationId", "operation", "status");
CREATE INDEX "organization_billing_operations_sourceSubscriptionId_status_idx" ON "organization_billing_operations"("sourceSubscriptionId", "status");

CREATE TABLE "subscription_email_outbox" (
  "id" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "emailType" TEXT NOT NULL,
  "payload" JSONB NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscription_email_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_email_outbox_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "subscription_email_outbox_dedupeKey_key" ON "subscription_email_outbox"("dedupeKey");
CREATE INDEX "subscription_email_outbox_status_availableAt_idx" ON "subscription_email_outbox"("status", "availableAt");
