import { fromMinor, roundRatio, toMinor } from "./money.mts";

const configuredIndiaTaxRate = Number(process.env.INDIA_GST_RATE_BPS ?? 1800);
if (!Number.isInteger(configuredIndiaTaxRate) || configuredIndiaTaxRate < 0 || configuredIndiaTaxRate > 10_000) {
  throw new RangeError("INDIA_GST_RATE_BPS must be an integer from 0 to 10000.");
}
export const INDIA_GST_RATE_BPS = configuredIndiaTaxRate;

export function normalizeTaxCountry(country: unknown): string {
  const normalized = String(country ?? "").trim().toUpperCase();
  if (["IN", "INDIA", "IND"].includes(normalized)) return "IN";
  return /^[A-Z]{2}$/.test(normalized) ? normalized : "UNKNOWN";
}

export function calculateSubscriptionTax(input: { baseAmount: number; currency: string; country: unknown }) {
  const baseMinor = toMinor(input.baseAmount, input.currency);
  const normalizedCountry = normalizeTaxCountry(input.country);
  const taxJurisdiction = normalizedCountry === "UNKNOWN" && String(input.currency ?? "").trim().toUpperCase() === "INR"
    ? "IN"
    : normalizedCountry;
  const taxRateBps = taxJurisdiction === "IN" ? INDIA_GST_RATE_BPS : 0;
  const taxMinor = roundRatio(baseMinor * BigInt(taxRateBps), 10_000n);
  return {
    taxableAmount: fromMinor(baseMinor, input.currency),
    taxRateBps,
    taxAmount: fromMinor(taxMinor, input.currency),
    grossAmount: fromMinor(baseMinor + taxMinor, input.currency),
    taxJurisdiction,
  };
}
