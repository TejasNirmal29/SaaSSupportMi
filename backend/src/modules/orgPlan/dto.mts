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
  offerId: z.string().cuid().optional(),
  confirmInPlaceOperationId: z.string().min(1).max(64).optional(),
});

export const VerifyBillingOperationDto = z.object({
  operationId: z.string().min(1),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  razorpaySubscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});

export const VerifyBillingPaymentDto = z.object({
  operationId: z.string().min(1),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/).optional(),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]+$/).optional(),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/).optional(),
  razorpaySubscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/).optional(),
  razorpaySubscriptionPaymentId: z.string().regex(/^pay_[A-Za-z0-9]+$/).optional(),
  razorpaySubscriptionSignature: z.string().regex(/^[a-fA-F0-9]{64}$/).optional(),
}).refine((body) => {
  const replacementFields = [body.razorpaySubscriptionId, body.razorpaySubscriptionPaymentId, body.razorpaySubscriptionSignature];
  return replacementFields.every((value) => value === undefined) || replacementFields.every((value) => value !== undefined);
  }, { message: "Replacement subscription authorization fields must be provided together." }).refine((body) => {
    const orderFields = [body.razorpayPaymentId, body.razorpayOrderId, body.razorpaySignature];
    const hasOrder = orderFields.every((value) => value !== undefined);
    const hasAnyOrder = orderFields.some((value) => value !== undefined);
    const hasSubscription = [body.razorpaySubscriptionId, body.razorpaySubscriptionPaymentId, body.razorpaySubscriptionSignature].every((value) => value !== undefined);
    return (hasOrder || hasSubscription) && (!hasAnyOrder || hasOrder);
  }, { message: "Provide a complete Razorpay order payment or subscription authorization." });

export const ReconcileBillingOperationDto = z.object({ operationId: z.string().min(1).max(64) });
export const AbortBillingOperationDto = z.object({ operationId: z.string().min(1).max(64) });
