-- These billing fields belong to per-charge records. The original GST migration
-- accidentally placed them on the provider tax-plan mapping table instead.
ALTER TABLE "razorpay_tax_plan_mappings"
  DROP COLUMN "amountCharged",
  DROP COLUMN "taxCollected";

ALTER TABLE "organization_subscription_charges"
  ADD COLUMN "amountCharged" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxCollected" BOOLEAN NOT NULL DEFAULT false;

UPDATE "organization_subscription_charges"
SET "amountCharged" = "grossAmount"
WHERE "amountCharged" = 0 AND "grossAmount" > 0;

ALTER TABLE "organization_subscription_charges"
  ALTER COLUMN "amountCharged" DROP DEFAULT;
