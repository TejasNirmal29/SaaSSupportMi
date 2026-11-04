ALTER TABLE "organization_subscriptions"
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "billingInterval" TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN "price" DECIMAL(14,2) NOT NULL DEFAULT 0;

ALTER TABLE "pending_organization_signups"
  ADD COLUMN "billingInterval" TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "price" DECIMAL(14,2) NOT NULL DEFAULT 0;

CREATE TABLE "plan_prices" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "billingInterval" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "razorpayPlanId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plan_prices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "plan_prices_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "plan_prices_positive_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "plan_prices_currency_check" CHECK ("currency" IN ('INR', 'USD', 'EUR', 'GBP', 'JPY')),
  CONSTRAINT "plan_prices_interval_check" CHECK ("billingInterval" IN ('monthly', 'yearly')),
  CONSTRAINT "plan_prices_jpy_whole_amount_check" CHECK ("currency" <> 'JPY' OR "amount" = trunc("amount"))
);
CREATE UNIQUE INDEX "plan_prices_razorpayPlanId_key" ON "plan_prices"("razorpayPlanId");
CREATE UNIQUE INDEX "plan_prices_planId_billingInterval_currency_key" ON "plan_prices"("planId", "billingInterval", "currency");
CREATE INDEX "plan_prices_currency_billingInterval_idx" ON "plan_prices"("currency", "billingInterval");

INSERT INTO "plan_prices" ("id", "planId", "billingInterval", "currency", "amount", "razorpayPlanId", "updatedAt")
SELECT 'price_' || substr(md5(plan."id" || ':monthly:INR'), 1, 24), plan."id", 'monthly', 'INR', plan."monthlyPriceInr", plan."razorpayPlanId", CURRENT_TIMESTAMP
FROM "plans" plan WHERE plan."monthlyPriceInr" > 0
ON CONFLICT ("planId", "billingInterval", "currency") DO NOTHING;

INSERT INTO "plan_prices" ("id", "planId", "billingInterval", "currency", "amount", "updatedAt")
SELECT 'price_' || substr(md5(plan."id" || ':yearly:INR'), 1, 24), plan."id", 'yearly', 'INR', plan."monthlyPriceInr" * 12, CURRENT_TIMESTAMP
FROM "plans" plan WHERE plan."monthlyPriceInr" > 0
ON CONFLICT ("planId", "billingInterval", "currency") DO NOTHING;

CREATE TABLE "enterprise_quote_requests" (
  "id" TEXT NOT NULL,
  "organizationName" TEXT NOT NULL,
  "contactName" TEXT NOT NULL,
  "contactEmail" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "requestedUsers" INTEGER NOT NULL,
  "requestedAdmins" INTEGER NOT NULL,
  "expectedTicketsPerMonth" INTEGER NOT NULL,
  "requestedStorageGb" INTEGER NOT NULL,
  "billingInterval" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "requirements" TEXT,
  "status" TEXT NOT NULL DEFAULT 'new',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_quote_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "enterprise_quote_requests_status_createdAt_idx" ON "enterprise_quote_requests"("status", "createdAt");
