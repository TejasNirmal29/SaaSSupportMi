-- CreateEnum
CREATE TYPE "TicketFulfillmentType" AS ENUM ('INTERNAL_TEAM', 'EXTERNAL_VENDOR');

-- CreateEnum
CREATE TYPE "VendorWorkStatus" AS ENUM ('ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'ON_HOLD', 'COMPLETED_PENDING_CLOSURE');

-- CreateEnum
CREATE TYPE "TicketApprovalStatus" AS ENUM ('NONE', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "ActorType" ADD VALUE 'EXTERNAL_VENDOR';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_APPROVAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_APPROVAL_DECIDED';
ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_ASSIGNED';
ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_STATUS_UPDATED';
ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_COMPLETION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'VENDOR_COMPLETION_REJECTED';

-- DropForeignKey
ALTER TABLE "ticket_attachments" DROP CONSTRAINT "ticket_attachments_uploadedById_fkey";

-- AlterTable
ALTER TABLE "ticket_attachments" ADD COLUMN     "attachmentType" TEXT,
ADD COLUMN     "isVendorVisible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "uploadedByVendorEmail" TEXT,
ADD COLUMN     "vendorAssignmentId" TEXT,
ALTER COLUMN "uploadedById" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ticket_comments" ADD COLUMN     "authorEmail" TEXT,
ADD COLUMN     "authorType" "ActorType" NOT NULL DEFAULT 'USER';

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "approvalStatus" "TicketApprovalStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "fulfillmentType" "TicketFulfillmentType" NOT NULL DEFAULT 'INTERNAL_TEAM',
ADD COLUMN     "pendingClosureValidation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vendorWorkStatus" "VendorWorkStatus";

-- CreateTable
CREATE TABLE "vendors" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "contactPerson" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "additionalEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "phone" TEXT,
    "address" TEXT,
    "serviceCategories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "remarks" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_contacts" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_branch_access" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_branch_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_vendor_assignments" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "recipientEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "instructions" TEXT,
    "sharedAttachmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "workStatus" "VendorWorkStatus" NOT NULL DEFAULT 'ASSIGNED',
    "technicianName" TEXT,
    "estimatedCompletion" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "assignedByUserId" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "revokeReason" TEXT,

    CONSTRAINT "ticket_vendor_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_approvals" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "recipientEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "instructions" TEXT,
    "sharedAttachmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requestedByUserId" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "TicketApprovalStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionRemarks" TEXT,

    CONSTRAINT "ticket_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_access_grants" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_access_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_access_sessions" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_access_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_otp_challenges" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_resolution_submissions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "submittedByEmail" TEXT NOT NULL,
    "technicianName" TEXT,
    "resolutionSummary" TEXT NOT NULL,
    "workCompleted" TEXT NOT NULL,
    "evidenceAttachmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'PENDING_VALIDATION',
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_resolution_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_email_outbox" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ticketId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "emailType" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ticket_email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendors_organizationId_isActive_idx" ON "vendors"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_organizationId_code_key" ON "vendors"("organizationId", "code");

-- CreateIndex
CREATE INDEX "vendor_contacts_vendorId_isActive_idx" ON "vendor_contacts"("vendorId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_contacts_vendorId_email_key" ON "vendor_contacts"("vendorId", "email");

-- CreateIndex
CREATE INDEX "vendor_branch_access_branchId_idx" ON "vendor_branch_access"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_branch_access_vendorId_branchId_key" ON "vendor_branch_access"("vendorId", "branchId");

-- CreateIndex
CREATE INDEX "ticket_vendor_assignments_ticketId_isActive_idx" ON "ticket_vendor_assignments"("ticketId", "isActive");

-- CreateIndex
CREATE INDEX "ticket_vendor_assignments_organizationId_vendorId_isActive_idx" ON "ticket_vendor_assignments"("organizationId", "vendorId", "isActive");

-- CreateIndex
CREATE INDEX "ticket_approvals_organizationId_status_idx" ON "ticket_approvals"("organizationId", "status");

-- CreateIndex
CREATE INDEX "ticket_approvals_ticketId_status_idx" ON "ticket_approvals"("ticketId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_access_grants_tokenHash_key" ON "vendor_access_grants"("tokenHash");

-- CreateIndex
CREATE INDEX "vendor_access_grants_ticketId_recipientEmail_idx" ON "vendor_access_grants"("ticketId", "recipientEmail");

-- CreateIndex
CREATE INDEX "vendor_access_grants_assignmentId_revokedAt_idx" ON "vendor_access_grants"("assignmentId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_access_sessions_sessionHash_key" ON "vendor_access_sessions"("sessionHash");

-- CreateIndex
CREATE INDEX "vendor_access_sessions_grantId_revokedAt_idx" ON "vendor_access_sessions"("grantId", "revokedAt");

-- CreateIndex
CREATE INDEX "vendor_otp_challenges_grantId_verifiedAt_idx" ON "vendor_otp_challenges"("grantId", "verifiedAt");

-- CreateIndex
CREATE INDEX "ticket_resolution_submissions_ticketId_status_idx" ON "ticket_resolution_submissions"("ticketId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_email_outbox_dedupeKey_key" ON "ticket_email_outbox"("dedupeKey");

-- CreateIndex
CREATE INDEX "ticket_email_outbox_status_availableAt_idx" ON "ticket_email_outbox"("status", "availableAt");

-- CreateIndex
CREATE INDEX "ticket_email_outbox_status_claimedAt_idx" ON "ticket_email_outbox"("status", "claimedAt");

-- CreateIndex
CREATE INDEX "ticket_email_outbox_organizationId_ticketId_idx" ON "ticket_email_outbox"("organizationId", "ticketId");

-- AddForeignKey
ALTER TABLE "ticket_attachments" ADD CONSTRAINT "ticket_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_contacts" ADD CONSTRAINT "vendor_contacts_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_branch_access" ADD CONSTRAINT "vendor_branch_access_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_vendor_assignments" ADD CONSTRAINT "ticket_vendor_assignments_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_vendor_assignments" ADD CONSTRAINT "ticket_vendor_assignments_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_approvals" ADD CONSTRAINT "ticket_approvals_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_approvals" ADD CONSTRAINT "ticket_approvals_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_access_grants" ADD CONSTRAINT "vendor_access_grants_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_access_grants" ADD CONSTRAINT "vendor_access_grants_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_access_grants" ADD CONSTRAINT "vendor_access_grants_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ticket_vendor_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_access_sessions" ADD CONSTRAINT "vendor_access_sessions_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "vendor_access_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_otp_challenges" ADD CONSTRAINT "vendor_otp_challenges_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "vendor_access_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_resolution_submissions" ADD CONSTRAINT "ticket_resolution_submissions_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

