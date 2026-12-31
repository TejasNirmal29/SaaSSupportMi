import { Router } from "express";
import platformController from "./controller.mts";
import authMiddleware, {
  requireRole,
  requireMinPlatformLevel,
} from "@/middlewares/authMiddleware.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  CreateOrganizationDto,
  PlanPricePreviewDto,
  UpdateOrganizationDto,
  IdParamDto,
  CreatePlanDto,
  UpdatePlanDto,
  PlanCodeParamDto,
  AssignPlanDto,
  CreatePlatformOperatorDto,
  UpdatePlatformOperatorDto,
  PlatformAuditQueryDto,
  EnterpriseQuoteStatusDto,
  CreateEnterprisePlanOfferDto,
  UpdateEnterprisePlanOfferDto,
} from "./dto.mts";

const router = Router();

router.use(authMiddleware, requireRole("PLATFORM_SUPER_ADMIN"));

router.get("/dashboard", asyncHandler(platformController.getDashboard));

router.get("/plans", asyncHandler(platformController.listPlans));
router.get("/plan-price-preview", validate(PlanPricePreviewDto, "query"), asyncHandler(platformController.planPricePreview));
router.get("/enterprise-quotes", asyncHandler(platformController.listEnterpriseQuotes));
router.patch("/enterprise-quotes/:id", validate(IdParamDto, "params"), validate(EnterpriseQuoteStatusDto), asyncHandler(platformController.updateEnterpriseQuoteStatus));
router.get("/enterprise-offers", asyncHandler(platformController.listEnterpriseOffers));
router.post("/enterprise-offers", validate(CreateEnterprisePlanOfferDto), asyncHandler(platformController.createEnterpriseOffer));
router.patch("/enterprise-offers/:id", validate(IdParamDto, "params"), validate(UpdateEnterprisePlanOfferDto), asyncHandler(platformController.updateEnterpriseOffer));
router.post(
  "/plans",
  validate(CreatePlanDto),
  asyncHandler(platformController.createPlan),
);
router.patch(
  "/plans/:code",
  validate(PlanCodeParamDto, "params"),
  validate(UpdatePlanDto),
  asyncHandler(platformController.updatePlan),
);
router.post(
  "/plans/:code/sync-razorpay-mappings",
  validate(PlanCodeParamDto, "params"),
  asyncHandler(platformController.syncPlanRazorpayMappings),
);

router.get("/organizations", asyncHandler(platformController.listOrganizations));

router.get(
  "/organizations/:id",
  validate(IdParamDto, "params"),
  asyncHandler(platformController.getOrganization),
);

router.post(
  "/organizations",
  validate(CreateOrganizationDto),
  asyncHandler(platformController.createOrganization),
);

router.patch(
  "/organizations/:id",
  validate(IdParamDto, "params"),
  validate(UpdateOrganizationDto),
  asyncHandler(platformController.updateOrganization),
);

router.post(
  "/organizations/:id/suspend",
  validate(IdParamDto, "params"),
  asyncHandler(platformController.suspendOrganization),
);

router.post(
  "/organizations/:id/activate",
  validate(IdParamDto, "params"),
  asyncHandler(platformController.activateOrganization),
);

router.post(
  "/organizations/:id/assign-plan",
  validate(IdParamDto, "params"),
  validate(AssignPlanDto),
  asyncHandler(platformController.assignPlan),
);

router.get("/operators", asyncHandler(platformController.listOperators));
router.post(
  "/operators",
  requireMinPlatformLevel("LEVEL_1"),
  validate(CreatePlatformOperatorDto),
  asyncHandler(platformController.createOperator),
);
router.patch(
  "/operators/:id",
  requireMinPlatformLevel("LEVEL_1"),
  validate(IdParamDto, "params"),
  validate(UpdatePlatformOperatorDto),
  asyncHandler(platformController.updateOperator),
);
router.patch(
  "/operators/:id/toggle",
  requireMinPlatformLevel("LEVEL_1"),
  validate(IdParamDto, "params"),
  asyncHandler(platformController.toggleOperator),
);

router.get(
  "/audit",
  validate(PlatformAuditQueryDto, "query"),
  asyncHandler(platformController.listAuditLogs),
);
router.get(
  "/audit/:id",
  validate(IdParamDto, "params"),
  asyncHandler(platformController.getAuditLog),
);

export default router;
