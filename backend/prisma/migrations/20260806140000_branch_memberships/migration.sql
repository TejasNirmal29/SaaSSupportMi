-- CreateTable
CREATE TABLE "branch_memberships" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_memberships_userId_idx" ON "branch_memberships"("userId");

-- CreateIndex
CREATE INDEX "branch_memberships_branchId_idx" ON "branch_memberships"("branchId");

-- CreateIndex
CREATE INDEX "branch_memberships_userId_isPrimary_idx" ON "branch_memberships"("userId", "isPrimary");

-- CreateIndex
CREATE UNIQUE INDEX "branch_memberships_userId_branchId_key" ON "branch_memberships"("userId", "branchId");

-- AddForeignKey
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: existing primary branchId → membership
INSERT INTO "branch_memberships" ("id", "userId", "branchId", "isPrimary", "createdAt")
SELECT
  replace(gen_random_uuid()::text, '-', ''),
  u.id,
  u."branchId",
  true,
  CURRENT_TIMESTAMP
FROM "users" u
WHERE u."branchId" IS NOT NULL
ON CONFLICT ("userId", "branchId") DO NOTHING;
