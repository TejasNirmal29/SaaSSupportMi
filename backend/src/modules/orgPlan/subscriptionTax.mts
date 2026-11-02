const configuredIndiaTaxRate = Number(process.env.INDIA_GST_RATE_BPS ?? 1800);
if (!Number.isInteger(configuredIndiaTaxRate) || configuredIndiaTaxRate < 0 || configuredIndiaTaxRate > 10_000) {
  throw new RangeError("INDIA_GST_RATE_BPS must be an integer from 0 to 10000.");
}
export const INDIA_GST_RATE_BPS = configuredIndiaTaxRate;

function currencyScale(currency: string): number {
  return currency.toUpperCase() === "JPY" ? 1 : 100;
}

export function normalizeTaxCountry(country: unknown): string {
  const normalized = String(country ?? "").trim().toUpperCase();
  if (["IN", "INDIA", "IND"].includes(normalized)) return "IN";
  return /^[A-Z]{2}$/.test(normalized) ? normalized : "UNKNOWN";
}

export function calculateSubscriptionTax(input: { baseAmount: number; currency: string; country: unknown }) {
  const scale = currencyScale(input.currency);
  const baseMinor = Math.round(Number(input.baseAmount) * scale);
  if (!Number.isSafeInteger(baseMinor) || baseMinor <= 0) throw new RangeError("Subscription base amount must be positive.");
  const taxJurisdiction = normalizeTaxCountry(input.country);
  const taxRateBps = taxJurisdiction === "IN" ? INDIA_GST_RATE_BPS : 0;
  const taxMinor = Math.round((baseMinor * taxRateBps) / 10_000);
  return {
    taxableAmount: baseMinor / scale,
    taxRateBps,
    taxAmount: taxMinor / scale,
    grossAmount: (baseMinor + taxMinor) / scale,
    taxJurisdiction,
  };
}
