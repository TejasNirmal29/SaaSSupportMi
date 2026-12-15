import { Router } from "express";
import authMiddleware, { requireRole } from "@/middlewares/authMiddleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import {
  getPlanUsage,
  requireOrganizationId,
} from "@/lib/planLimits.mts";
import { validate } from "@/lib/validator.mts";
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

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
    const usage = await getPlanUsage(orgId);
    HttpResponse.ok(res, usage, "Organization plan usage");
  }),
);

router.get("/billing/plans", asyncHandler(async (_req, res) => {
  HttpResponse.ok(res, await listBillablePlans(), "Available subscription plans");
}));

router.get("/billing/enterprise-offers", requireRole("ORG_ADMIN"), asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  HttpResponse.ok(res, await listOrganizationPlanOffers(orgId), "Organization Enterprise offers");
}));

router.get("/billing", asyncHandler(async (req, res) => {
  const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
  console.log("it log                               ",await getOrganizationBilling(orgId));
  
  HttpResponse.ok(res, await getOrganizationBilling(orgId), "Organization billing");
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
  const { planCode, currency, billingInterval, mode, offerId } = req.body as { planCode: string; currency: string; billingInterval: string; mode: "now" | "renewal"; offerId?: string };
  HttpResponse.created(res, await startOrganizationPlanChange(orgId, user.id, planCode, currency, billingInterval, mode, offerId), "Plan change checkout started");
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
  HttpResponse.ok(res, await cancelOrganizationSubscription(orgId), "Cancellation scheduled");
}));

export default router;
