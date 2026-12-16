import { securityRouter } from "./security.router.mts";
import { Router } from "express";
import authController from "./controller.mts";
import authMiddleware, { requireRole } from "@/middlewares/authMiddleware.mts";
import { validate } from "@/lib/validator.mts";
import { authRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  LoginDto,
  OrgLoginDto,
  EmailOrgLoginDto,
  SelectOrganizationDto,
  PlatformLoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
  OrgSlugParamDto,
} from "./dto.mts";

const router = Router();
router.use("/security", securityRouter);

// GET /auth/org/:slug — public org lookup for login screens
router.get(
  "/org/:slug",
  validate(OrgSlugParamDto, "params"),
  asyncHandler(authController.getOrgBySlug),
);

// GET /auth/me — fresh session (plan/features from DB)
router.get("/me", authMiddleware, asyncHandler(authController.getSession));

// POST /auth/org/login — organization portal (admin + agent)
router.post(
  "/org/login",
  authRateLimiter,
  validate(EmailOrgLoginDto),
  asyncHandler(authController.loginAsOrgMember),
);
router.post("/org/select", authRateLimiter, validate(SelectOrganizationDto), asyncHandler(authController.selectOrganization));

// POST /auth/platform/login — platform SaaS operator
router.post(
  "/platform/login",
  authRateLimiter,
  validate(PlatformLoginDto),
  asyncHandler(authController.loginAsPlatformAdmin),
);

// Legacy aliases → unified org login (backward compatible)
router.post(
  "/admin/login",
  authRateLimiter,
  validate(OrgLoginDto),
  asyncHandler(authController.loginAsOrgMember),
);

router.post(
  "/technician/login",
  authRateLimiter,
  validate(OrgLoginDto),
  asyncHandler(authController.loginAsOrgMember),
);
// POST /auth/technician/clock-in  (public, accepts credentials)
router.post(
  "/technician/clock-in",
  authRateLimiter,
  validate(LoginDto),
  asyncHandler(authController.clockInTechnician),
);

// POST /auth/technician/clock-out  (protected — technician JWT)
router.post(
  "/technician/clock-out",
  authMiddleware,
  requireRole("EMPLOYEE"),
  asyncHandler(authController.clockOutTechnician),
);

// POST /auth/forgot-password
router.post(
  "/forgot-password",
  authRateLimiter,
  validate(ForgotPasswordDto),
  asyncHandler(authController.forgotPassword),
);

// POST /auth/reset-password
router.post(
  "/reset-password",
  authRateLimiter,
  validate(ResetPasswordDto),
  asyncHandler(authController.resetPassword),
);

// POST /auth/change-password  (protected)
router.post(
  "/change-password",
  authMiddleware,
  authRateLimiter,
  validate(ChangePasswordDto),
  asyncHandler(authController.changePassword),
);

export default router;
