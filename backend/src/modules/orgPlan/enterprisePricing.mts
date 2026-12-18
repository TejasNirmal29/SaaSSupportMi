import { AppError } from "@/middlewares/error.middleware.mts";
import { annualBasePrice, fromMinor, toMinor } from "./money.mts";

/** A quote's monthly base is the source for its discounted annual price. */
export function resolveEnterprisePricing<T extends { amount: number; monthlyBaseAmount?: number; currency: string; billingInterval: string }>(dto: T) {
  const input = dto.billingInterval === "monthly" ? dto.amount : dto.monthlyBaseAmount;
  if (input == null || !Number.isFinite(input) || input <= 0 || toMinor(input, dto.currency) <= 0n) {
    throw new AppError("Enter a valid monthly base price to calculate the Enterprise offer.", 400);
  }
  const monthly = fromMinor(toMinor(input, dto.currency), dto.currency);
  const amount = dto.billingInterval === "yearly" ? annualBasePrice(monthly, dto.currency) : monthly;
  if (amount > 100000000) throw new AppError("The calculated Enterprise price exceeds the supported limit.", 400);
  return { ...dto, monthlyBaseAmount: monthly, amount };
}
