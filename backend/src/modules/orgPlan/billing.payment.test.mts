import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma.mts", () => ({ prisma: {} }));
vi.mock("@/modules/public/signup.mts", () => ({ finalizePublicSignupFromWebhook: vi.fn() }));
import { handleRazorpayWebhook, matchesCapturedPayment, verifySubscriptionSignature } from "./billing.mts";

afterEach(() => vi.unstubAllEnvs());
describe("Razorpay payment verification", () => {
  it("accepts only the full captured amount in the expected currency", () => {
    const payment = { status: "captured", amount: 11800, amount_refunded: 0, currency: "INR" };
    expect(matchesCapturedPayment(payment, 118, "INR")).toBe(true);
    for (const invalid of [
      { ...payment, amount: 500 }, { ...payment, status: "authorized" },
      { ...payment, status: "refunded" }, { ...payment, amount_refunded: 1 },
      { ...payment, currency: "USD" },
    ]) expect(matchesCapturedPayment(invalid, 118, "INR")).toBe(false);
  });
  it("rejects forged checkout and webhook signatures before accessing the database", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "test-key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "checkout-secret");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "webhook-secret");
    const signature = createHmac("sha256", "checkout-secret").update("pay_123|sub_123").digest("hex");
    expect(verifySubscriptionSignature("pay_123", "sub_123", signature)).toBe(true);
    expect(verifySubscriptionSignature("pay_123", "sub_other", signature)).toBe(false);
    await expect(handleRazorpayWebhook(Buffer.from('{"event":"subscription.charged"}'), "bad", "event")).rejects.toMatchObject({ statusCode: 400 });
  });
});
