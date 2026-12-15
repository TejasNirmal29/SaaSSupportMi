ALTER TABLE "users"
  ADD COLUMN "mfaPendingExpiresAt" TIMESTAMP(3),
  ADD COLUMN "mfaPendingSessionId" TEXT,
  ADD COLUMN "mfaAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "mfaLockedUntil" TIMESTAMP(3);
-- Existing unfinished setups have no expiry and must be restarted.
UPDATE "users" SET "mfaPending" = NULL WHERE "mfaPending" IS NOT NULL;
