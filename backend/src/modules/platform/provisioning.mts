import { AppError } from "@/middlewares/error.middleware.mts";

export function resolveProvisioningTerms(input: {
  plan: { code: string; isActive: boolean; isPublic: boolean; monthlyPriceInr: number };
  price: { amount: unknown } | null;
  currency: string;
  billingInterval: string;
  billingMode?: "unpaid" | "platform_managed";
  endsOn?: string | null;
  defaultFreeYear?: boolean;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  if (!input.plan.isActive) throw new AppError("The selected plan is inactive.", 409);
  const legacyMonthly = input.currency === "INR" && input.billingInterval === "monthly";
  const freeCustom = input.plan.code === "CUSTOMIZE";
  if (!input.price && !legacyMonthly && !freeCustom) {
    throw new AppError("Configure the selected currency and billing interval first.", 409);
  }
  const amount = Number(input.price?.amount ?? (legacyMonthly ? input.plan.monthlyPriceInr : 0));
  if (!Number.isFinite(amount) || amount < 0 || (!freeCustom && amount === 0) || (freeCustom && amount !== 0)) {
    throw new AppError("Configure a valid price for the selected plan and billing period.", 409);
  }
  const billingMode = input.billingMode ?? (amount === 0 || input.endsOn ? "platform_managed" : "unpaid");
  if (billingMode === "unpaid" && (!input.plan.isPublic || !input.price || amount <= 0)) {
    throw new AppError("Unpaid organizations require a public plan with a configured online price.", 400);
  }
  let end = input.endsOn ? new Date(input.endsOn) : null;
  if (end && (!Number.isFinite(end.getTime()) || end <= now)) throw new AppError("Choose a future validity end date.", 400);
  if (billingMode === "unpaid") end = null;
  if (!end && billingMode === "platform_managed" && amount === 0 && input.defaultFreeYear) {
    end = new Date(now);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  }
  return { amount, billingMode, end };
}
