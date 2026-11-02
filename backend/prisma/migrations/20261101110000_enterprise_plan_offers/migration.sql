ALTER TABLE "plans"
  ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "organization_plan_offers" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "billingInterval" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "baseAmount" DECIMAL(14,2) NOT NULL,
  "taxableAmount" DECIMAL(14,2) NOT NULL,
  "taxRateBps" INTEGER NOT NULL,
  "taxAmount" DECIMAL(14,2) NOT NULL,
  "grossAmount" DECIMAL(14,2) NOT NULL,
  "taxJurisdiction" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'offered',
  "terms" TEXT,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organization_plan_offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_plan_offers_org_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_plan_offers_plan_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "organization_plan_offers_base_amount_check" CHECK ("baseAmount" > 0),
  CONSTRAINT "organization_plan_offers_tax_check" CHECK ("grossAmount" = "taxableAmount" + "taxAmount" AND "taxRateBps" BETWEEN 0 AND 10000),
  CONSTRAINT "organization_plan_offers_currency_check" CHECK ("currency" IN ('INR', 'USD', 'EUR', 'GBP', 'JPY')),
  CONSTRAINT "organization_plan_offers_interval_check" CHECK ("billingInterval" IN ('monthly', 'yearly')),
  CONSTRAINT "organization_plan_offers_jpy_amount_check" CHECK ("currency" <> 'JPY' OR "baseAmount" = trunc("baseAmount"))
);

CREATE INDEX "organization_plan_offers_org_status_expiry_idx"
  ON "organization_plan_offers"("organizationId", "status", "expiresAt");
CREATE INDEX "organization_plan_offers_plan_status_idx"
  ON "organization_plan_offers"("planId", "status");
