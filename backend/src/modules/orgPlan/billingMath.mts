import { fromMinor, roundRatio, toMinor } from "./money.mts";

export function amountToRazorpaySubunits(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new RangeError("Amount must be positive.");
  const subunits = toMinor(amount, currency);
  if (subunits <= 0n) throw new RangeError("Amount is below the minimum payable unit.");
  return Number(subunits);
}

export function addBillingInterval(start: Date, interval: "monthly" | "yearly"): Date {
  if (!Number.isFinite(start.getTime())) throw new RangeError("A valid billing period start is required.");
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  if (interval === "monthly") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCFullYear(end.getUTCFullYear() + 1);
  const lastDayOfMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDayOfMonth));
  return end;
}

export function calculateProratedUpgradeAmount(input: {
  currentPrice: number; targetPrice: number; currentStart: Date; currentEnd: Date; now?: Date; currency: string;
  currentInterval?: "monthly" | "yearly"; targetInterval?: "monthly" | "yearly";
}): number {
  const now = input.now ?? new Date();
  if (![input.currentPrice, input.targetPrice].every(value => Number.isFinite(value) && value >= 0)) {
    throw new RangeError("Plan prices must be finite non-negative amounts.");
  }
  const durationMs = input.currentEnd.getTime() - input.currentStart.getTime();
  const remainingMs = input.currentEnd.getTime() - now.getTime();
  if (!Number.isFinite(durationMs) || !Number.isFinite(remainingMs) || durationMs <= 0) throw new RangeError("Verified billing period boundaries are required.");
  if (remainingMs <= 0) return 0;
  const currentInterval = input.currentInterval ?? "monthly";
  const targetInterval = input.targetInterval ?? currentInterval;
  const current = toMinor(input.currentPrice, input.currency);
  const target = toMinor(input.targetPrice, input.currency);
  // Bill whole remaining days, including the current partial day.
  const dayMs = 86_400_000;
  const duration = BigInt(Math.ceil(durationMs / dayMs));
  const remaining = BigInt(Math.min(Number(duration), Math.ceil(remainingMs / dayMs)));
  let amount: bigint;
  if (currentInterval === targetInterval) {
    amount = target > current ? roundRatio((target - current) * remaining, duration) : 0n;
  } else {
    // Credit the actual paid source period; only the future target cycle uses
    // the standard 30-day month or 365-day year convention.
    const targetDays = targetInterval === "yearly" ? 365n : 30n;
    const difference = target * duration - current * targetDays;
    amount = difference > 0n ? roundRatio(difference * remaining, duration * targetDays) : 0n;
  }
  return fromMinor(amount, input.currency);
}

export function calculateTrialUpgradeAmount(input: {
  targetPrice: number; trialStart: Date; trialEnd: Date; now?: Date; currency: string;
  targetInterval: "monthly" | "yearly";
}): number {
  const now = input.now ?? new Date();
  const durationMs = input.trialEnd.getTime() - input.trialStart.getTime();
  const remainingMs = input.trialEnd.getTime() - now.getTime();
  if (!Number.isFinite(durationMs) || !Number.isFinite(remainingMs) || durationMs <= 0) throw new RangeError("Verified trial boundaries are required.");
  if (remainingMs <= 0) return 0;

  // Match VisitMI: a trial consumes whole days. The first partial day counts
  // as a full remaining day, so a just-started 30-day trial is charged as 30/30
  // of the target monthly price instead of losing value to elapsed hours.
  const dayMs = 86_400_000;
  const trialDays = Math.ceil(durationMs / dayMs);
  const elapsedTrialDays = Math.max(0, Math.floor((now.getTime() - input.trialStart.getTime()) / dayMs));
  const targetCycleDays = input.targetInterval === "yearly" ? 365 : 30;
  const remainingTrialDays = Math.max(0, Math.min(targetCycleDays, trialDays - elapsedTrialDays));
  const amount = roundRatio(toMinor(input.targetPrice, input.currency) * BigInt(remainingTrialDays), BigInt(targetCycleDays));
  return fromMinor(amount, input.currency);
}
