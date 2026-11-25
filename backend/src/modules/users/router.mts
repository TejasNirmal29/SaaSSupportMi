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
  UserOptionsQueryDto,
  IdParamDto,
  BulkCreateUserDto,
  BulkSendCredentialsDto,
} from "./dto.mts";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { MAX_IMPORT_FILE_BYTES } from "./import-utils.mts";
import { EmployeeImportRequestDto, ResendEmployeeInvitationsDto } from "./dto.mts";

const router = Router();
const importLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
const invitationLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMPORT_FILE_BYTES, files: 1 }, fileFilter: (_req, file, cb) => cb(null, /\.(csv|xlsx)$/i.test(file.originalname)) });
router.use(authMiddleware);

router.get("/import/template.xlsx", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), asyncHandler(controller.downloadImportTemplate));
router.get("/import/template.csv", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), asyncHandler(controller.downloadImportCsv));
router.get("/import/example.csv", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), asyncHandler(controller.downloadImportExampleCsv));
router.post("/import/preview", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), importUpload.single("file"), asyncHandler(controller.previewEmployeeImport));
router.post("/import/validate", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), validate(EmployeeImportRequestDto), asyncHandler(controller.validateEmployeeImport));
router.post("/import", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), importLimiter, validate(EmployeeImportRequestDto), asyncHandler(controller.importEmployees));
router.post("/import/invitations/resend", requireRole("ORG_ADMIN"), requirePermission(P.AGENTS_WRITE), invitationLimiter, validate(ResendEmployeeInvitationsDto), asyncHandler(controller.resendInvitations));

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
  validate(UserOptionsQueryDto, "query"),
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
  importLimiter,
  validate(BulkCreateUserDto),
  asyncHandler(controller.bulkCreate),
);

router.post(
  "/bulk-send-credentials",
  requireRole("ORG_ADMIN"),
  requirePermission(P.AGENTS_WRITE),
  invitationLimiter,
  validate(BulkSendCredentialsDto),
  asyncHandler(controller.bulkSendCredentials),
);

export default router;
