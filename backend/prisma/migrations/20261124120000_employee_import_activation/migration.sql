ALTER TABLE "users"
  ALTER COLUMN "joinDate" TYPE DATE USING "joinDate"::date,
  ADD COLUMN "mustSetPassword" BOOLEAN NOT NULL DEFAULT false;
