import { Router } from "express";
import authenticate, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { ReminderListQueryDto } from "./dto.mts";
import reminderController from "./controller.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { assertFeature, requireOrganizationId } from "@/lib/planLimits.mts";
import type { Request, Response, NextFunction } from "express";

const requireSlaFeature = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
    await assertFeature(orgId, "sla");
    next();
  } catch (err) {
    next(err);
  }
};

const router = Router();

router.use(authenticate);
router.use(requireRole("ORG_ADMIN", "EMPLOYEE"));
router.use(requirePermission(P.SLA_READ));
router.use(asyncHandler(requireSlaFeature));

router.get(
  "/",
  validate(ReminderListQueryDto, "query"),
  asyncHandler(reminderController.getReminders),
);

router.get("/count", asyncHandler(reminderController.getCount));

export default router;
