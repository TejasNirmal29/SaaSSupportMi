ALTER TABLE "users" ADD COLUMN "recoveryEmail" VARCHAR(254),
  ADD COLUMN "recoveryEmailVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "recoveryEmailVersion" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "users_recoveryEmail_idx" ON "users"("recoveryEmail");

CREATE TABLE "recovery_email_challenges" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sessionId" TEXT NOT NULL,
  "tokenVersion" INTEGER NOT NULL,
  "targetEmail" VARCHAR(254) NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "recovery_email_challenges_userId_createdAt_idx" ON "recovery_email_challenges"("userId", "createdAt");
