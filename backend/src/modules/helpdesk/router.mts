import { Router } from "express";
import authMiddleware, {
  requireRole,
  requirePermission,
  requirePlanFeature,
} from "@/middlewares/authMiddleware.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { P } from "@/lib/permissions.mts";
import helpdeskController from "./controller.mts";
import {
  UpdateTicketSettingsDto,
  CreateSavedViewDto,
  UpdateSavedViewDto,
  CreateCannedResponseDto,
  UpdateCannedResponseDto,
  IdParamDto,
} from "./dto.mts";

const router = Router();
router.use(authMiddleware);

router.get(
  "/stats",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.DASHBOARD_READ),
  asyncHandler(helpdeskController.getStats),
);

router.get(
  "/settings/tickets",
  requirePermission(P.SETTINGS_READ),
  requirePlanFeature("sla"),
  asyncHandler(helpdeskController.getTicketSettings),
);

router.patch(
  "/settings/tickets",
  requireRole("ORG_ADMIN"),
  requirePermission(P.SETTINGS_WRITE),
  requirePlanFeature("sla"),
  validate(UpdateTicketSettingsDto),
  asyncHandler(helpdeskController.updateTicketSettings),
);

router.get(
  "/saved-views",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  asyncHandler(helpdeskController.listSavedViews),
);

router.post(
  "/saved-views",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(CreateSavedViewDto),
  asyncHandler(helpdeskController.createSavedView),
);

router.patch(
  "/saved-views/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  validate(UpdateSavedViewDto),
  asyncHandler(helpdeskController.updateSavedView),
);

router.delete(
  "/saved-views/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(helpdeskController.deleteSavedView),
);

router.get(
  "/canned-responses",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_COMMENT),
  asyncHandler(helpdeskController.listCannedResponses),
);

router.post(
  "/canned-responses",
  requireRole("ORG_ADMIN"),
  requirePermission(P.SETTINGS_WRITE),
  validate(CreateCannedResponseDto),
  asyncHandler(helpdeskController.createCannedResponse),
);

router.patch(
  "/canned-responses/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.SETTINGS_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateCannedResponseDto),
  asyncHandler(helpdeskController.updateCannedResponse),
);

router.delete(
  "/canned-responses/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.SETTINGS_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(helpdeskController.deleteCannedResponse),
);

export default router;
