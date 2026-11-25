import { Router } from "express";
import reportsController from "./controller.mts";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  TechReportQueryDto,
  OverviewQueryDto,
  CustomerReportQueryDto,
} from "./dto.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { assertFeature, requireOrganizationId } from "@/lib/planLimits.mts";
import type { Request, Response, NextFunction } from "express";

const requireReportsFeature = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const orgId = requireOrganizationId((req as AuthRequest).user.organizationId);
    await assertFeature(orgId, "reports");
    next();
  } catch (err) {
    next(err);
  }
};

const router = Router();
router.use(authMiddleware);
router.use(asyncHandler(requireReportsFeature));

router.get(
  "/export/overview/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(OverviewQueryDto, "query"),
  asyncHandler(reportsController.exportOverviewExcel),
);

router.get(
  "/export/overview/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(OverviewQueryDto, "query"),
  asyncHandler(reportsController.exportOverviewCsv),
);

router.get(
  "/export/leaderboard/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(TechReportQueryDto, "query"),
  asyncHandler(reportsController.exportLeaderboardExcel),
);

router.get(
  "/export/leaderboard/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(TechReportQueryDto, "query"),
  asyncHandler(reportsController.exportLeaderboardCsv),
);

router.get(
  "/export/site-overview/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(CustomerReportQueryDto, "query"),
  asyncHandler(reportsController.exportSiteOverviewExcel),
);

router.get(
  "/export/site-overview/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(CustomerReportQueryDto, "query"),
  asyncHandler(reportsController.exportSiteOverviewCsv),
);

router.get(
  "/export/technician-detail/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(TechReportQueryDto, "query"),
  asyncHandler(reportsController.exportTechnicianDetailExcel),
);

router.get(
  "/export/technician-detail/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(TechReportQueryDto, "query"),
  asyncHandler(reportsController.exportTechnicianDetailCsv),
);

router.get(
  "/export/customer-detail/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(CustomerReportQueryDto, "query"),
  asyncHandler(reportsController.exportCustomerDetailExcel),
);

router.get(
  "/export/customer-detail/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_EXPORT),
  validate(CustomerReportQueryDto, "query"),
  asyncHandler(reportsController.exportCustomerDetailCsv),
);

router.get(
  "/overview",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_READ),
  validate(OverviewQueryDto, "query"),
  asyncHandler(reportsController.getOverview),
);

router.get(
  "/technicians",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_READ),
  validate(TechReportQueryDto, "query"),
  asyncHandler(reportsController.getTechReport),
);

router.get(
  "/customers",
  requireRole("ORG_ADMIN"),
  requirePermission(P.REPORTS_READ),
  validate(CustomerReportQueryDto, "query"),
  asyncHandler(reportsController.getCustomerReport),
);

router.get(
  "/my-report",
  requireRole("EMPLOYEE"),
  requirePermission(P.DASHBOARD_READ),
  validate(OverviewQueryDto, "query"),
  asyncHandler(reportsController.getMyReport),
);

export default router;
