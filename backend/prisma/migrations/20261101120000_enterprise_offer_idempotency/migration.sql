ALTER TABLE "organization_plan_offers"
  ADD COLUMN "idempotencyKey" TEXT;

UPDATE "organization_plan_offers"
SET "idempotencyKey" = 'legacy_' || "id"
WHERE "idempotencyKey" IS NULL;

ALTER TABLE "organization_plan_offers"
  ALTER COLUMN "idempotencyKey" SET NOT NULL;

CREATE UNIQUE INDEX "organization_plan_offers_idempotencyKey_key"
  ON "organization_plan_offers"("idempotencyKey");
