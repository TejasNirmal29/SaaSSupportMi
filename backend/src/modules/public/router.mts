import { Router } from "express";
import asyncHandler from "@/lib/asyncHandler.mts";
import { validate } from "@/lib/validator.mts";
import HttpResponse from "@/utils/response.mts";
import { publicTrackRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import { TrackTicketQueryDto } from "./dto.mts";
import { trackTicket } from "./service.mts";

const router = Router();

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
