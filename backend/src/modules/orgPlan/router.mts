import { Router } from "express";
import authMiddleware, { requireRole, requireSystemAdmin } from "@/middlewares/authMiddleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import {
  getPlanUsage,
  requireOrganizationId,
} from "@/lib/planLimits.mts";
import { validate } from "@/lib/validator.mts";
import { prisma } from "@/lib/prisma.mts";
import { billingIdempotency } from "./billingIdempotency.mts";
import { StartBillingCheckoutDto, StartPlanChangeDto, VerifyBillingCheckoutDto, VerifyBillingOperationDto, VerifyBillingPaymentDto, ReconcileBillingOperationDto, AbortBillingOperationDto } from "./dto.mts";
import {
  cancelOrganizationSubscription,
  cancelPendingOrganizationCheckout,
  getOrganizationBilling,
  listBillablePlans,
  listOrganizationPlanOffers,
  startOrganizationCheckout,
  startOrganizationPlanChange,
  startOrganizationRenewal,
  cancelOrganizationRenewal,
  cancelScheduledOrganizationPlanChange,
  abortImmediatePlanUpgrade,
  reconcileImmediatePlanUpgrade,
  verifyBillingOperation,
  verifyImmediatePlanUpgrade,
  verifyPaymentMethodUpdate,
  verifyOrganizationCheckout,
} from "./billing.mts";

const router = Router();

router.use(authMiddleware, requireRole("ORG_ADMIN", "EMPLOYEE"));

// Billing mutations are reserved for the organization’s primary administrator.
// Read endpoints remain available to organization administrators.
router.use("/billing", (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD") return next();
  return requireSystemAdmin(req, res, next);
});
router.use("/billing", billingIdempotency);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
    const usage = await getPlanUsage(orgId);
    HttpResponse.ok(res, usage, "Organization plan usage");
  }),
);

router.get("/billing/plans", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  HttpResponse.ok(res, await listBillablePlans(requireOrganizationId((req as AuthRequest).user.organizationId)), "Available subscription plans");
}));

router.get("/billing/enterprise-offers", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await listOrganizationPlanOffers(orgId), "Organization Enterprise offers");
}));

router.get("/billing", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await getOrganizationBilling(orgId), "Organization billing");
}));

router.get("/billing/welcome", requireSystemAdmin, asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const organizationId = requireOrganizationId(user.organizationId);
  const [account, trial] = await Promise.all([
    prisma.user.findFirst({ where: { id: user.id, organizationId }, select: { billingWelcomeSeenAt: true } }),
    prisma.organizationSubscription.findFirst({ where: { organizationId, status: "trialing", trialEndsAt: { gt: new Date() }, paymentMethod: "complimentary_trial" }, select: { trialEndsAt: true } }),
  ]);
  HttpResponse.ok(res, { show: Boolean(account && !account.billingWelcomeSeenAt && trial), trialEndsAt: trial?.trialEndsAt ?? null }, "Trial welcome");
}));

router.post("/billing/welcome/dismiss", asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const organizationId = requireOrganizationId(user.organizationId);
  await prisma.user.updateMany({ where: { id: user.id, organizationId, billingWelcomeSeenAt: null }, data: { billingWelcomeSeenAt: new Date() } });
  HttpResponse.ok(res, null, "Trial welcome dismissed");
}));

router.post("/billing/checkout", requireRole("ORG_ADMIN"), validate(StartBillingCheckoutDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const { planCode, currency, billingInterval } = req.body as { planCode: string; currency: string; billingInterval: string };
  HttpResponse.created(res, await startOrganizationCheckout(orgId, user.id, planCode, currency, billingInterval), "Razorpay checkout started");
}));

router.post("/billing/checkout/cancel", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await cancelPendingOrganizationCheckout(orgId), "Pending checkout cancelled");
}));

router.post("/billing/renew", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  HttpResponse.created(res, await startOrganizationRenewal(orgId, user.id), "Renewal checkout started");
}));

router.post("/billing/renew/cancel", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await cancelOrganizationRenewal(orgId), "Scheduled renewal cancelled");
}));

router.post("/billing/plan-change", requireRole("ORG_ADMIN"), validate(StartPlanChangeDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const { planCode, currency, billingInterval, mode, offerId, confirmInPlaceOperationId } = req.body as { planCode: string; currency: string; billingInterval: string; mode: "now" | "renewal"; offerId?: string; confirmInPlaceOperationId?: string };
  HttpResponse.created(res, await startOrganizationPlanChange(orgId, user.id, planCode, currency, billingInterval, mode, offerId, confirmInPlaceOperationId), "Plan change checkout started");
}));

router.post("/billing/operation/verify", requireRole("ORG_ADMIN"), validate(VerifyBillingOperationDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const body = req.body as { operationId: string; razorpayPaymentId: string; razorpaySubscriptionId: string; razorpaySignature: string };
  HttpResponse.ok(res, await verifyBillingOperation({ organizationId: orgId, operationId: body.operationId, paymentId: body.razorpayPaymentId, subscriptionId: body.razorpaySubscriptionId, signature: body.razorpaySignature }), "Billing operation authorized");
}));

router.post("/billing/plan-change/payment/verify", requireRole("ORG_ADMIN"), validate(VerifyBillingPaymentDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const body = req.body as { operationId: string; razorpayPaymentId?: string; razorpayOrderId?: string; razorpaySignature?: string; razorpaySubscriptionId?: string; razorpaySubscriptionPaymentId?: string; razorpaySubscriptionSignature?: string };
  HttpResponse.ok(res, await verifyImmediatePlanUpgrade({ organizationId: orgId, operationId: body.operationId, paymentId: body.razorpayPaymentId, orderId: body.razorpayOrderId, orderSignature: body.razorpaySignature, subscriptionId: body.razorpaySubscriptionId, subscriptionPaymentId: body.razorpaySubscriptionPaymentId, subscriptionSignature: body.razorpaySubscriptionSignature }), "Plan upgraded");
}));

router.post("/billing/plan-change/reconcile", requireRole("ORG_ADMIN"), validate(ReconcileBillingOperationDto), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  const body = req.body as { operationId: string };
  HttpResponse.ok(res, await reconcileImmediatePlanUpgrade({ organizationId: orgId, operationId: body.operationId }), "Upgrade reconciled");
}));

router.post("/billing/plan-change/abort", requireRole("ORG_ADMIN"), validate(AbortBillingOperationDto), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  const body = req.body as { operationId: string };
  HttpResponse.ok(res, await abortImmediatePlanUpgrade({ organizationId: orgId, operationId: body.operationId }), "Upgrade checkout cancellation processed");
}));

router.post("/billing/plan-change/cancel", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await cancelScheduledOrganizationPlanChange(orgId), "Scheduled plan change cancelled");
}));

router.post("/billing/verify", requireRole("ORG_ADMIN"), validate(VerifyBillingCheckoutDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const body = req.body as { razorpayPaymentId: string; razorpaySubscriptionId: string; razorpaySignature: string };
  HttpResponse.ok(res, await verifyOrganizationCheckout({
    organizationId: orgId,
    paymentId: body.razorpayPaymentId,
    subscriptionId: body.razorpaySubscriptionId,
    signature: body.razorpaySignature,
  }), "Subscription activated");
}));

router.post("/billing/payment-method/verify", requireRole("ORG_ADMIN"), validate(VerifyBillingCheckoutDto), asyncHandler(async (req, res) => {
  const user = (req as AuthRequest).user;
  const orgId = requireOrganizationId(user.organizationId);
  const body = req.body as { razorpayPaymentId: string; razorpaySubscriptionId: string; razorpaySignature: string };
  HttpResponse.ok(res, await verifyPaymentMethodUpdate({ organizationId: orgId, paymentId: body.razorpayPaymentId, subscriptionId: body.razorpaySubscriptionId, signature: body.razorpaySignature }), "Payment method updated");
}));

router.post("/billing/cancel", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  const result = await cancelOrganizationSubscription(orgId);
  HttpResponse.ok(res, result, result.cancelledDuringTrial ? "Trial cancelled" : "Cancellation scheduled");
}));

export default router;
