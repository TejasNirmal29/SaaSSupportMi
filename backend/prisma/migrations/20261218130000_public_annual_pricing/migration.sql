-- Apply the 5% annual discount to public catalog prices. Existing subscription
-- and private quote snapshots are intentionally preserved.
UPDATE "plan_prices" AS yearly
SET "amount" = round(monthly."amount" * 12 * 0.95, CASE WHEN monthly."currency" = 'JPY' THEN 0 ELSE 2 END),
    "razorpayPlanId" = NULL,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "plan_prices" AS monthly
JOIN "plans" AS plan ON plan."id" = monthly."planId" AND plan."isPublic" = true
WHERE monthly."billingInterval" = 'monthly'
  AND yearly."billingInterval" = 'yearly'
  AND yearly."planId" = monthly."planId" AND yearly."currency" = monthly."currency"
  AND yearly."amount" <> round(monthly."amount" * 12 * 0.95, CASE WHEN monthly."currency" = 'JPY' THEN 0 ELSE 2 END);

INSERT INTO "plan_prices" ("id", "planId", "billingInterval", "currency", "amount", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, monthly."planId", 'yearly', monthly."currency",
       round(monthly."amount" * 12 * 0.95, CASE WHEN monthly."currency" = 'JPY' THEN 0 ELSE 2 END),
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "plan_prices" AS monthly
JOIN "plans" AS plan ON plan."id" = monthly."planId" AND plan."isPublic" = true
WHERE monthly."billingInterval" = 'monthly'
  AND NOT EXISTS (SELECT 1 FROM "plan_prices" AS yearly WHERE yearly."planId" = monthly."planId"
    AND yearly."currency" = monthly."currency" AND yearly."billingInterval" = 'yearly');
