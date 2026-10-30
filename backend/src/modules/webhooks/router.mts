import { Router } from "express";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import { handleRazorpayWebhook } from "@/modules/orgPlan/billing.mts";

const router = Router();

router.post("/razorpay", asyncHandler(async (req, res) => {
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
  const result = await handleRazorpayWebhook(
    rawBody,
    req.get("x-razorpay-signature"),
    req.get("x-razorpay-event-id"),
  );
  HttpResponse.ok(res, result, "Webhook received");
}));

export default router;
