-- Additive rollout. Existing rows stay NULL until the controlled backfill runs.
ALTER TABLE "tickets" ADD COLUMN "publicId" TEXT;
ALTER TABLE "tickets" ADD COLUMN "trackingVerificationSentAt" TIMESTAMP(3);
ALTER TABLE "tickets" ALTER COLUMN "publicId" SET DEFAULT ('SM-' || upper(replace(gen_random_uuid()::text, '-', '')));
CREATE UNIQUE INDEX "tickets_publicId_key" ON "tickets"("publicId");
