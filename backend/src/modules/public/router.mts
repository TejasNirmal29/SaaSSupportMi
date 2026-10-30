import { Router } from "express";
import asyncHandler from "@/lib/asyncHandler.mts";
import { validate } from "@/lib/validator.mts";
import HttpResponse from "@/utils/response.mts";
import { authRateLimiter, publicTrackRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import { EnterpriseQuoteDto, PublicSignupDto, TrackTicketQueryDto, VerifyPublicSignupDto } from "./dto.mts";
import { trackTicket } from "./service.mts";
import { listPublicPlans, startPublicSignup, submitEnterpriseQuote, verifyPublicSignup } from "./signup.mts";

const router = Router();

router.get("/plans", asyncHandler(async (_req, res) => {
  HttpResponse.ok(res, await listPublicPlans(), "Available SupportMi plans");
}));

router.post("/signup/checkout", authRateLimiter, validate(PublicSignupDto), asyncHandler(async (req, res) => {
  HttpResponse.created(res, await startPublicSignup(req.body), "Signup checkout started");
}));

router.post("/signup/enterprise-quote", authRateLimiter, validate(EnterpriseQuoteDto), asyncHandler(async (req, res) => {
  HttpResponse.created(res, await submitEnterpriseQuote(req.body), "Enterprise quote request received");
}));

router.post("/signup/verify", authRateLimiter, validate(VerifyPublicSignupDto), asyncHandler(async (req, res) => {
  HttpResponse.ok(res, await verifyPublicSignup(req.body), "Signup completed");
}));

router.get(
  "/tickets/track",
  publicTrackRateLimiter,
  validate(TrackTicketQueryDto, "query"),
  asyncHandler(async (req, res) => {
    const query = req.parsedQuery as {
      orgSlug: string;
      ticketNo: string;
    };
    const data = await trackTicket(query);
    HttpResponse.ok(res, data, "Ticket status");
  }),
);

export default router;
