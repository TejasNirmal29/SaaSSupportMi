ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TICKET_STATUS_CHANGED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TICKET_REOPENED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TICKET_COMMENT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'USER_UNASSIGNED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SLA_REMINDER';

ALTER TABLE "notifications" ADD COLUMN "eventKey" TEXT;
DROP INDEX IF EXISTS "notifications_type_entityType_entityId_recipientId_key";
CREATE UNIQUE INDEX "notifications_eventKey_key" ON "notifications"("eventKey");
