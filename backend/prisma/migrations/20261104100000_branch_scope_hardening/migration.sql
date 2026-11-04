-- Keep every existing ticket in its creator/requester's primary branch when possible.
-- Fall back to the organization's HQ (or oldest active branch) for legacy tickets.
-- Older branch admin endpoints allowed organizations to deactivate every
-- branch, so restore one active default before enforcing ticket.branchId.
INSERT INTO "branches" (
  "id", "organizationId", "name", "code", "isActive", "createdAt", "updatedAt"
)
SELECT
  replace(gen_random_uuid()::text, '-', ''),
  o.id,
  'Main Branch (' || o.id || ')',
  'HQ',
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "branches" b
  WHERE b."organizationId" = o.id AND b."isActive" = true
);

-- Organizations created after the earlier backfill may have users whose
-- memberships all point to inactive branches; restore active membership.
UPDATE "branch_memberships" m
SET "isPrimary" = false
FROM "branches" inactive
WHERE inactive.id = m."branchId"
  AND inactive."isActive" = false
  AND m."isPrimary" = true;

INSERT INTO "branch_memberships" (
  "id", "userId", "branchId", "isPrimary", "createdAt"
)
SELECT
  replace(gen_random_uuid()::text, '-', ''),
  u.id,
  b.id,
  true,
  CURRENT_TIMESTAMP
FROM "users" u
INNER JOIN LATERAL (
  SELECT branch.id
  FROM "branches" branch
  WHERE branch."organizationId" = u."organizationId"
    AND branch."isActive" = true
  ORDER BY CASE WHEN branch.code = 'HQ' THEN 0 ELSE 1 END,
    branch."createdAt" ASC
  LIMIT 1
) b ON true
WHERE u."organizationId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "branch_memberships" m
    INNER JOIN "branches" active_branch
      ON active_branch.id = m."branchId"
      AND active_branch."isActive" = true
    WHERE m."userId" = u.id
  )
ON CONFLICT ("userId", "branchId") DO NOTHING;

WITH unassigned_primary AS (
  SELECT id, row_number() OVER (
    PARTITION BY "userId"
    ORDER BY (
      SELECT branch."isActive"
      FROM "branches" branch
      WHERE branch.id = m."branchId"
    ) DESC, "createdAt" ASC, id ASC
  ) AS position
  FROM "branch_memberships" m
  WHERE NOT EXISTS (
    SELECT 1 FROM "branch_memberships" p
    WHERE p."userId" = m."userId" AND p."isPrimary" = true
  )
)
UPDATE "branch_memberships" m
SET "isPrimary" = true
FROM unassigned_primary p
WHERE m.id = p.id AND p.position = 1;

UPDATE "users" u
SET "branchId" = m."branchId"
FROM "branch_memberships" m
WHERE m."userId" = u.id
  AND m."isPrimary" = true;

UPDATE "tickets" t
SET "branchId" = COALESCE(
  (
    SELECT COALESCE(m."branchId", u."branchId")
    FROM "users" u
    LEFT JOIN LATERAL (
      SELECT bm."branchId"
      FROM "branch_memberships" bm
      INNER JOIN "branches" b ON b.id = bm."branchId" AND b."isActive" = true
      WHERE bm."userId" = u.id
      ORDER BY bm."isPrimary" DESC, bm."createdAt" ASC
      LIMIT 1
    ) m ON true
    WHERE u.id = COALESCE(t."requestedByUserId", t."createdByUserId")
      AND u."organizationId" = t."organizationId"
  ),
  (
    SELECT b.id
    FROM "branches" b
    WHERE b."organizationId" = t."organizationId"
      AND b."isActive" = true
    ORDER BY CASE WHEN b.code = 'HQ' THEN 0 ELSE 1 END, b."createdAt" ASC
    LIMIT 1
  )
)
WHERE t."branchId" IS NULL;

-- All organizations are provisioned with an active default branch. Make the
-- ticket's branch a required part of its tenant data model going forward.
ALTER TABLE "tickets" ALTER COLUMN "branchId" SET NOT NULL;

-- A branch with tickets is retained as inactive instead of being deleted.
ALTER TABLE "tickets" DROP CONSTRAINT IF EXISTS "tickets_branchId_fkey";
ALTER TABLE "tickets"
  ADD CONSTRAINT "tickets_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "branches"(id)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- One user has exactly one primary branch; other memberships remain many-to-many.
WITH ranked_primary AS (
  SELECT id, row_number() OVER (
    PARTITION BY "userId"
    ORDER BY "createdAt" ASC, id ASC
  ) AS position
  FROM "branch_memberships"
  WHERE "isPrimary" = true
)
UPDATE "branch_memberships" m
SET "isPrimary" = false
FROM ranked_primary r
WHERE m.id = r.id AND r.position > 1;

UPDATE "users" u
SET "branchId" = m."branchId"
FROM "branch_memberships" m
WHERE m."userId" = u.id
  AND m."isPrimary" = true;

CREATE UNIQUE INDEX IF NOT EXISTS "branch_memberships_one_primary_per_user_key"
  ON "branch_memberships" ("userId")
  WHERE "isPrimary" = true;
