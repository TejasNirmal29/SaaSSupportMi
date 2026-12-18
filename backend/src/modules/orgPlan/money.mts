/** Convert decimal prices to minor units without binary floating-point arithmetic. */
export function currencyScale(currency: string): number {
  return currency.toUpperCase() === "JPY" ? 1 : 100;
}

export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw new RangeError("A non-negative amount and positive divisor are required.");
  return (numerator + denominator / 2n) / denominator;
}

export function toMinor(amount: number | string, currency: string): bigint {
  const value = String(amount);
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) throw new RangeError("A finite non-negative amount is required.");
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0) - fraction.length;
  if (Math.abs(exponent) > 100) throw new RangeError("Amount is out of range.");
  const digits = BigInt(match[1] + fraction) * BigInt(currencyScale(currency));
  const minor = exponent >= 0 ? digits * 10n ** BigInt(exponent) : roundRatio(digits, 10n ** BigInt(-exponent));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Amount is out of range.");
  return minor;
}

export function fromMinor(amount: bigint, currency: string): number {
  if (amount < 0n || amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Amount is out of range.");
  return Number(amount) / currencyScale(currency);
}

export function annualBasePrice(monthly: number, currency: string): number {
  return fromMinor(roundRatio(toMinor(monthly, currency) * 12n * 95n, 100n), currency);
}
