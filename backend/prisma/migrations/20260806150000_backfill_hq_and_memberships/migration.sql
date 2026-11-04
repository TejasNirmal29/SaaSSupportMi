-- One-time: ensure every org has a main branch, and active users are members.

-- 1) Head Office (HQ) for orgs that still have no branches
INSERT INTO "branches" ("id", "organizationId", "name", "code", "isActive", "createdAt", "updatedAt")
SELECT
  replace(gen_random_uuid()::text, '-', ''),
  o.id,
  'Head Office',
  'HQ',
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "branches" b WHERE b."organizationId" = o.id
);

-- 2) Active org users with no memberships → primary on HQ (or oldest active branch)
INSERT INTO "branch_memberships" ("id", "userId", "branchId", "isPrimary", "createdAt")
SELECT
  replace(gen_random_uuid()::text, '-', ''),
  u.id,
  main.id,
  true,
  CURRENT_TIMESTAMP
FROM "users" u
INNER JOIN LATERAL (
  SELECT b.id
  FROM "branches" b
  WHERE b."organizationId" = u."organizationId"
    AND b."isActive" = true
  ORDER BY
    CASE WHEN b.code = 'HQ' THEN 0 ELSE 1 END,
    b."createdAt" ASC
  LIMIT 1
) main ON true
WHERE u."organizationId" IS NOT NULL
  AND u."isActive" = true
  AND u.role IN ('ORG_ADMIN', 'EMPLOYEE')
  AND NOT EXISTS (
    SELECT 1 FROM "branch_memberships" m WHERE m."userId" = u.id
  )
ON CONFLICT ("userId", "branchId") DO NOTHING;

-- 3) Sync User.branchId from primary membership when still null
UPDATE "users" u
SET "branchId" = m."branchId"
FROM "branch_memberships" m
WHERE m."userId" = u.id
  AND m."isPrimary" = true
  AND u."branchId" IS NULL;
