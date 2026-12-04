-- Recoverable leases for email outbox claims.
ALTER TABLE "subscription_email_outbox" ADD COLUMN "claimedAt" TIMESTAMP(3);
CREATE INDEX "subscription_email_outbox_status_claimedAt_idx"
  ON "subscription_email_outbox"("status", "claimedAt");

-- Remove any duplicates before enforcing the dedupe key. Keep the oldest row.
DELETE FROM "notifications" a
USING "notifications" b
WHERE a."id" > b."id"
  AND a."type" = b."type"
  AND a."entityType" IS NOT DISTINCT FROM b."entityType"
  AND a."entityId" IS NOT DISTINCT FROM b."entityId"
  AND a."recipientId" = b."recipientId";

CREATE UNIQUE INDEX "notifications_type_entityType_entityId_recipientId_key"
  ON "notifications"("type", "entityType", "entityId", "recipientId");
