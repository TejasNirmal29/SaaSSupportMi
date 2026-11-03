-- CreateIndex
CREATE INDEX "razorpay_tax_plan_mappings_currency_billingInterval_idx" ON "razorpay_tax_plan_mappings"("currency", "billingInterval");

-- RenameForeignKey
ALTER TABLE "organization_plan_offers" RENAME CONSTRAINT "organization_plan_offers_org_fkey" TO "organization_plan_offers_organizationId_fkey";

-- RenameForeignKey
ALTER TABLE "organization_plan_offers" RENAME CONSTRAINT "organization_plan_offers_plan_fkey" TO "organization_plan_offers_planId_fkey";

-- RenameForeignKey
ALTER TABLE "organization_subscription_charges" RENAME CONSTRAINT "organization_subscription_charges_organization_fkey" TO "organization_subscription_charges_organizationId_fkey";

-- RenameForeignKey
ALTER TABLE "organization_subscription_charges" RENAME CONSTRAINT "organization_subscription_charges_subscription_fkey" TO "organization_subscription_charges_organizationSubscription_fkey";

-- RenameIndex
ALTER INDEX "organization_billing_operations_organizationId_operation_status" RENAME TO "organization_billing_operations_organizationId_operation_st_idx";

-- RenameIndex
ALTER INDEX "organization_plan_offers_org_status_expiry_idx" RENAME TO "organization_plan_offers_organizationId_status_expiresAt_idx";

-- RenameIndex
ALTER INDEX "organization_plan_offers_plan_status_idx" RENAME TO "organization_plan_offers_planId_status_idx";

-- RenameIndex
ALTER INDEX "organization_subscription_charges_event_key" RENAME TO "organization_subscription_charges_razorpayEventId_key";

-- RenameIndex
ALTER INDEX "organization_subscription_charges_org_date_idx" RENAME TO "organization_subscription_charges_organizationId_chargedAt_idx";

-- RenameIndex
ALTER INDEX "organization_subscription_charges_payment_key" RENAME TO "organization_subscription_charges_razorpayPaymentId_key";

-- RenameIndex
ALTER INDEX "razorpay_tax_plan_mappings_lookup_key" RENAME TO "razorpay_tax_plan_mappings_planId_billingInterval_currency__key";
