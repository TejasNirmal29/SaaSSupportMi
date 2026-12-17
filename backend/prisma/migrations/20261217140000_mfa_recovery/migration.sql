ALTER TABLE "users" ADD COLUMN "mfaReenrollmentRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "mfa_backup_codes" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "codeHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mfa_backup_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mfa_backup_codes_codeHash_key" ON "mfa_backup_codes"("codeHash");
CREATE INDEX "mfa_backup_codes_userId_idx" ON "mfa_backup_codes"("userId");
ALTER TABLE "mfa_backup_codes" ADD CONSTRAINT "mfa_backup_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "mfa_recovery_requests" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
  "tokenVersion" INTEGER NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "approvedBy" TEXT, "verificationRef" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "mfa_recovery_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mfa_recovery_requests_organizationId_status_expiresAt_idx" ON "mfa_recovery_requests"("organizationId", "status", "expiresAt");
CREATE INDEX "mfa_recovery_requests_userId_status_idx" ON "mfa_recovery_requests"("userId", "status");
ALTER TABLE "mfa_recovery_requests" ADD CONSTRAINT "mfa_recovery_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
