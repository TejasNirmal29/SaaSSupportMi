-- Allow zero-price plans (e.g. ₹0 customize plans) in plan_prices
ALTER TABLE "plan_prices" DROP CONSTRAINT IF EXISTS "plan_prices_positive_amount_check";
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_non_negative_amount_check" CHECK ("amount" >= 0);
