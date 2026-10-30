import { Router } from "express";
import authMiddleware, {
  requirePermission,
  requirePlanFeature,
  requireRole,
} from "@/middlewares/authMiddleware.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { P } from "@/lib/permissions.mts";
import orgRoleController from "./controller.mts";
import {
  CreateOrgRoleDto,
  UpdateOrgRoleDto,
  OrgRoleIdParamDto,
} from "./dto.mts";

const router = Router();
router.use(
  authMiddleware,
  requireRole("ORG_ADMIN"),
  requirePlanFeature("rbac"),
);

router.get(
  "/permissions",
  requirePermission(P.ROLES_MANAGE, P.USERS_READ, P.AGENTS_READ),
  asyncHandler(orgRoleController.permissionsCatalog),
);

router.get(
  "/",
  requirePermission(P.ROLES_MANAGE, P.USERS_READ, P.AGENTS_READ, P.AGENTS_WRITE),
  asyncHandler(orgRoleController.list),
);

router.post(
  "/",
  requirePermission(P.ROLES_MANAGE),
  validate(CreateOrgRoleDto),
  asyncHandler(orgRoleController.create),
);

router.patch(
  "/:id",
  requirePermission(P.ROLES_MANAGE),
  validate(OrgRoleIdParamDto, "params"),
  validate(UpdateOrgRoleDto),
  asyncHandler(orgRoleController.update),
);

router.delete(
  "/:id",
  requirePermission(P.ROLES_MANAGE),
  validate(OrgRoleIdParamDto, "params"),
  asyncHandler(orgRoleController.remove),
);

export default router;
