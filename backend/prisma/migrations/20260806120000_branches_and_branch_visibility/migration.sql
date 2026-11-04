-- AlterEnum
ALTER TYPE "TicketVisibility" ADD VALUE IF NOT EXISTS 'BRANCH';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'BRANCH_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'BRANCH_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'BRANCH_DELETED';

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "managerId" TEXT,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "branchId" TEXT;

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "branchId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "branches_organizationId_idx" ON "branches"("organizationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "branches_managerId_idx" ON "branches"("managerId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "branches_organizationId_name_key" ON "branches"("organizationId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "users_branchId_idx" ON "users"("branchId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tickets_branchId_idx" ON "tickets"("branchId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "branches" ADD CONSTRAINT "branches_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "branches" ADD CONSTRAINT "branches_managerId_fkey"
    FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "tickets" ADD CONSTRAINT "tickets_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
