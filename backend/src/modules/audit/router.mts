import { Router } from "express";
import authMiddleware, {
  requireRole,
  requirePermission,
  requirePlanFeature,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { validate } from "@/lib/validator.mts";
import auditController from "./controller.mts";
import { AuditLogListQueryDto, IdParamDto } from "./dto.mts";

const router = Router();

/** Org-scoped audit — separate from platform `/platform/audit` (all tenants). */
router.use(
  authMiddleware,
  requireRole("ORG_ADMIN"),
  requirePermission(P.AUDIT_READ),
  requirePlanFeature("auditLogs"),
);

router.get(
  "/",
  validate(AuditLogListQueryDto, "query"),
  asyncHandler(auditController.getAuditLogs),
);

router.get(
  "/:id",
  validate(IdParamDto, "params"),
  asyncHandler(auditController.getAuditLogById),
);

export default router;
