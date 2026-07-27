import { Router } from "express";
import controller from "./controller.mts";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  CreateUserDto,
  UpdateUserDto,
  UpdateUserProfileDto,
  UserListQueryDto,
  IdParamDto,
  BulkCreateUserDto,
  BulkSendCredentialsDto,
} from "./dto.mts";

const router = Router();
router.use(authMiddleware);

router.patch(
  "/profile",
  requireRole("EMPLOYEE", "ORG_ADMIN"),
  validate(UpdateUserProfileDto),
  asyncHandler(controller.updateProfile),
);

router.get(
  "/profile",
  requireRole("EMPLOYEE", "ORG_ADMIN"),
  asyncHandler(controller.getProfile),
);

router.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  asyncHandler(controller.getOptions),
);

router.get(
  "/export/excel",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  validate(UserListQueryDto, "query"),
  asyncHandler(controller.exportUsersExcel),
);

router.get(
  "/export/csv",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  validate(UserListQueryDto, "query"),
  asyncHandler(controller.exportUsersCsv),
);

router.get(
  "/export/pdf",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  validate(UserListQueryDto, "query"),
  asyncHandler(controller.exportUsersPdf),
);

router.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  validate(UserListQueryDto, "query"),
  asyncHandler(controller.getAll),
);

router.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.AGENTS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(controller.getById),
);

router.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  validate(CreateUserDto),
  asyncHandler(controller.create),
);

router.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateUserDto),
  asyncHandler(controller.update),
);

router.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(controller.delete),
);

router.post(
  "/bulk",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  validate(BulkCreateUserDto),
  asyncHandler(controller.bulkCreate),
);

router.post(
  "/bulk-send-credentials",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  validate(BulkSendCredentialsDto),
  asyncHandler(controller.bulkSendCredentials),
);

export default router;
