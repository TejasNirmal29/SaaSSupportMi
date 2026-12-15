-- AlterTable
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "subscriptionEndsOn" TIMESTAMP(3);

ALTER TABLE "organizations" ALTER COLUMN "billingCountry" SET DEFAULT 'IN';
