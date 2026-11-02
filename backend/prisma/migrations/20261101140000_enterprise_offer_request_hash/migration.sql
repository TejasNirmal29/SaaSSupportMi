ALTER TABLE "organization_plan_offers"
  ADD COLUMN "requestHash" TEXT;

UPDATE "organization_plan_offers"
SET "requestHash" = 'legacy_' || "id"
WHERE "requestHash" IS NULL;

ALTER TABLE "organization_plan_offers"
  ALTER COLUMN "requestHash" SET NOT NULL;
