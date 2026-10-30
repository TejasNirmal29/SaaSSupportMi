import { z } from "zod";

export const StartBillingCheckoutDto = z.object({
  planCode: z.string().min(2).max(40).regex(/^[A-Za-z][A-Za-z0-9_]*$/).trim(),
  billingInterval: z.enum(["monthly", "yearly"]).default("monthly"),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]).default("INR"),
});

export const VerifyBillingCheckoutDto = z.object({
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  razorpaySubscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});

export const StartPlanChangeDto = StartBillingCheckoutDto.extend({
  mode: z.enum(["now", "renewal"]),
});

export const VerifyBillingOperationDto = z.object({
  operationId: z.string().min(1),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  razorpaySubscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});

export const VerifyBillingPaymentDto = z.object({
  operationId: z.string().min(1),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]+$/),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});
