ALTER TABLE "users" ADD COLUMN "mfaSecret" TEXT, ADD COLUMN "mfaPending" TEXT, ADD COLUMN "mfaLastStep" INTEGER;
CREATE TABLE "auth_sessions" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "userAgent" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "challengeHash" TEXT UNIQUE
);
CREATE INDEX "auth_sessions_userId_expiresAt_idx" ON "auth_sessions"("userId","expiresAt");
CREATE TABLE "support_resources" (
 "id" TEXT PRIMARY KEY, "kind" TEXT NOT NULL, "title" TEXT NOT NULL, "content" TEXT NOT NULL,
 "published" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "support_submissions" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "organizationId" TEXT, "kind" TEXT NOT NULL,
 "subject" TEXT NOT NULL, "details" TEXT NOT NULL, "rating" INTEGER, "status" TEXT NOT NULL DEFAULT 'open',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "support_submissions_organizationId_createdAt_idx" ON "support_submissions"("organizationId","createdAt");
