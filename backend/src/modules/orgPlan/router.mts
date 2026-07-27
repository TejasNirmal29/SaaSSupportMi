import { Router } from "express";
import authMiddleware, { requireRole } from "@/middlewares/authMiddleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import {
  getPlanUsage,
  requireOrganizationId,
} from "@/lib/planLimits.mts";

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

export default router;
