// src/modules/customer/router.mts
import { Router, type Request, type Response, type NextFunction } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import multer from "multer";
import customerController from "./controller.mts";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  CreateCustomerDto,
  QuickCreateCustomerDto,
  UpdateCustomerDto,
  CustomerListQueryDto,
  IdParamDto,
  CustomerSearchQueryDto,
  SoftDeleteCustomerDto,
  CustomerImportRowsDto,
  CustomerImportCommitDto,
} from "./dto.mts";
import { CUSTOMER_IMPORT_MAX_BYTES } from "./import-utils.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

const router = Router();

// Granular per-authenticated-user/IP rate limiters for customer import
const customerPreviewLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const user = (req as Request & { user?: { id?: string; organizationId?: string } }).user;
    if (user?.id) return `user:${user.organizationId ?? "platform"}:${user.id}`;
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    return `ip:${ipKeyGenerator(ip)}`;
  },
  message: { success: false, message: "Too many file previews. Please wait a minute before uploading again." },
});

const customerValidationLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const user = (req as Request & { user?: { id?: string; organizationId?: string } }).user;
    if (user?.id) return `user:${user.organizationId ?? "platform"}:${user.id}`;
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    return `ip:${ipKeyGenerator(ip)}`;
  },
  message: { success: false, message: "Too many row validation requests. Please wait a moment." },
});

const customerImportCommitLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const user = (req as Request & { user?: { id?: string; organizationId?: string } }).user;
    if (user?.id) return `user:${user.organizationId ?? "platform"}:${user.id}`;
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    return `ip:${ipKeyGenerator(ip)}`;
  },
  message: { success: false, message: "Import limit reached. Please wait a minute before submitting another import." },
});
const customerImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CUSTOMER_IMPORT_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (/\.(csv|xlsx)$/i.test(file.originalname)) callback(null, true);
    else callback(new AppError("Choose a .csv or .xlsx file.", 415));
  },
});
const parseCustomerImportUpload = (req: Request, res: Response, next: NextFunction) => {
  customerImportUpload.single("file")(req, res, (error) => {
    if (!error) { next(); return; }
    if ((error as { code?: string }).code === "LIMIT_FILE_SIZE") {
      next(new AppError("Choose a file smaller than 3 MB.", 413));
      return;
    }
    next(error);
  });
};
router.use(authMiddleware);

router.get("/import/template.xlsx", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), asyncHandler(customerController.downloadCustomerImportTemplate));
router.get("/import/template.csv", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), asyncHandler(customerController.downloadCustomerImportCsv));
router.get("/import/example.csv", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), asyncHandler(customerController.downloadCustomerImportExampleCsv));
router.post("/import/preview", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), customerPreviewLimiter, parseCustomerImportUpload, asyncHandler(customerController.previewCustomerImport));
router.post("/import/validate", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), customerValidationLimiter, validate(CustomerImportRowsDto), asyncHandler(customerController.validateCustomerImport));
router.post("/import", requireRole("ORG_ADMIN"), requirePermission(P.CONTACTS_WRITE), customerImportCommitLimiter, validate(CustomerImportCommitDto), asyncHandler(customerController.importCustomers));

router.get(
  "/search",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerSearchQueryDto, "query"),
  asyncHandler(customerController.search),
);

router.get(
  "/search-lite",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerSearchQueryDto, "query"),
  asyncHandler(customerController.searchLite),
);

router.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  asyncHandler(customerController.getCustomerOptions),
);

router.get(
  "/export/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersExcel),
);

router.get(
  "/export/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersCsv),
);

router.get(
  "/export/pdf",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersPdf),
);

router.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.getAllCustomers),
);

router.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(customerController.getCustomerById),
);

// Minimal-field create used inline from ticket creation (channel=EXTERNAL)
router.post(
  "/quick",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_WRITE),
  validate(QuickCreateCustomerDto),
  asyncHandler(customerController.quickCreateCustomer),
);

router.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(CreateCustomerDto),
  asyncHandler(customerController.createCustomer),
);

router.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateCustomerDto),
  asyncHandler(customerController.updateCustomer),
);

router.post(
  "/:id/restore",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(customerController.restoreCustomer),
);

router.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  validate(SoftDeleteCustomerDto),
  asyncHandler(customerController.deleteCustomer),
);

export default router;
