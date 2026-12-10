ALTER TABLE IF EXISTS "vendor_branch_access"
  DROP CONSTRAINT IF EXISTS "vendor_branch_access_vendorId_fkey";

ALTER TABLE IF EXISTS "vendor_branch_access"
  RENAME TO "vendor_branch_access_legacy";
