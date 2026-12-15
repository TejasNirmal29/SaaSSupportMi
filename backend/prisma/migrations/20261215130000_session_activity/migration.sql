ALTER TABLE "auth_sessions" ADD COLUMN "ipAddress" TEXT, ADD COLUMN "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "auth_sessions" SET "lastSeenAt" = "createdAt";
