export function amountToRazorpaySubunits(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new RangeError("Amount must be positive.");
  return Math.round(amount * (currency.toUpperCase() === "JPY" ? 1 : 100));
}

export function calculateProratedUpgradeAmount(input: {
  currentPrice: number; targetPrice: number; currentStart: Date; currentEnd: Date; now?: Date; currency: string;
}): number {
  const now = input.now ?? new Date();
  const durationMs = input.currentEnd.getTime() - input.currentStart.getTime();
  const remainingMs = input.currentEnd.getTime() - now.getTime();
  if (durationMs <= 0 || remainingMs <= 0) return 0;
  const amount = Math.max(0, input.targetPrice - input.currentPrice) * Math.min(1, remainingMs / durationMs);
  return input.currency.toUpperCase() === "JPY" ? Math.ceil(amount) : Math.round(amount * 100) / 100;
}
