-- Use SupportMi's configured yearly base prices (before GST) rather than
-- deriving yearly prices as twelve monthly payments.
UPDATE "plan_prices" AS price
SET "amount" = CASE plan."code"
      WHEN 'BASIC' THEN 9999
      WHEN 'BUSINESS' THEN 24999
      WHEN 'ENTERPRISE' THEN 49999
    END,
    "razorpayPlanId" = NULL,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "plans" AS plan
WHERE price."planId" = plan."id"
  AND plan."code" IN ('BASIC', 'BUSINESS', 'ENTERPRISE')
  AND price."billingInterval" = 'yearly'
  AND price."currency" = 'INR';

-- Tax-inclusive Razorpay mappings contain the old annual totals and must be
-- recreated from the new base prices when the next checkout starts.
DELETE FROM "razorpay_tax_plan_mappings" AS mapping
USING "plans" AS plan
WHERE mapping."planId" = plan."id"
  AND plan."code" IN ('BASIC', 'BUSINESS', 'ENTERPRISE')
  AND mapping."billingInterval" = 'yearly'
  AND mapping."currency" = 'INR';
