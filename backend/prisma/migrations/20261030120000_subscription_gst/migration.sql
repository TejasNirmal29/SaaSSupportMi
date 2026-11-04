ALTER TABLE "organizations"
  ADD COLUMN "billingCountry" TEXT NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "billingState" TEXT,
  ADD COLUMN "gstin" TEXT;

ALTER TABLE "organization_subscriptions"
  ADD COLUMN "taxableAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxRateBps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "grossAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxJurisdiction" TEXT NOT NULL DEFAULT 'UNKNOWN';

ALTER TABLE "organization_billing_operations"
  ADD COLUMN "taxableAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxRateBps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "grossAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxJurisdiction" TEXT NOT NULL DEFAULT 'UNKNOWN';

ALTER TABLE "pending_organization_signups"
  ADD COLUMN "billingCountry" TEXT NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "billingState" TEXT,
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "taxableAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxRateBps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "grossAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxJurisdiction" TEXT NOT NULL DEFAULT 'UNKNOWN';

UPDATE "organization_subscriptions"
SET "taxableAmount" = "price", "grossAmount" = "price"
WHERE "taxableAmount" = 0 AND "grossAmount" = 0 AND "price" > 0;

CREATE TABLE "razorpay_tax_plan_mappings" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "billingInterval" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "taxJurisdiction" TEXT NOT NULL,
  "taxRateBps" INTEGER NOT NULL,
  "taxableAmount" DECIMAL(14,2) NOT NULL,
  "taxAmount" DECIMAL(14,2) NOT NULL,
  "grossAmount" DECIMAL(14,2) NOT NULL,
  "amountCharged" DECIMAL(14,2) NOT NULL,
  "taxCollected" BOOLEAN NOT NULL DEFAULT false,
  "razorpayPlanId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "razorpay_tax_plan_mappings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "razorpay_tax_plan_mappings_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "razorpay_tax_plan_mappings_tax_check" CHECK ("grossAmount" = "taxableAmount" + "taxAmount" AND "taxRateBps" BETWEEN 0 AND 10000),
  CONSTRAINT "razorpay_tax_plan_mappings_currency_check" CHECK ("currency" IN ('INR', 'USD', 'EUR', 'GBP', 'JPY'))
);
CREATE UNIQUE INDEX "razorpay_tax_plan_mappings_razorpayPlanId_key" ON "razorpay_tax_plan_mappings"("razorpayPlanId");
CREATE UNIQUE INDEX "razorpay_tax_plan_mappings_lookup_key" ON "razorpay_tax_plan_mappings"("planId", "billingInterval", "currency", "taxJurisdiction", "taxRateBps");

CREATE TABLE "organization_subscription_charges" (
  "id" TEXT NOT NULL,
  "razorpayEventId" TEXT NOT NULL,
  "razorpayPaymentId" TEXT,
  "organizationSubscriptionId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "taxJurisdiction" TEXT NOT NULL,
  "taxRateBps" INTEGER NOT NULL,
  "taxableAmount" DECIMAL(14,2) NOT NULL,
  "taxAmount" DECIMAL(14,2) NOT NULL,
  "grossAmount" DECIMAL(14,2) NOT NULL,
  "chargedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_subscription_charges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_subscription_charges_subscription_fkey" FOREIGN KEY ("organizationSubscriptionId") REFERENCES "organization_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_subscription_charges_organization_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_subscription_charges_tax_check" CHECK ("grossAmount" = "taxableAmount" + "taxAmount" AND "taxRateBps" BETWEEN 0 AND 10000)
);
CREATE UNIQUE INDEX "organization_subscription_charges_event_key" ON "organization_subscription_charges"("razorpayEventId");
CREATE UNIQUE INDEX "organization_subscription_charges_payment_key" ON "organization_subscription_charges"("razorpayPaymentId");
CREATE INDEX "organization_subscription_charges_org_date_idx" ON "organization_subscription_charges"("organizationId", "chargedAt");
