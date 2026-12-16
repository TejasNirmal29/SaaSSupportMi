import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { requirePermission, type AuthRequest } from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { buildVendorCsv, buildVendorWorkbook, VENDOR_IMPORT_MAX_BYTES } from "./import-utils.mts";
import { importVendors, previewVendorImport, validateVendorImport, vendorImportCommitDto, vendorImportRowsDto } from "./import-service.mts";

const router = Router();
router.use("/import", requirePermission(P.VENDORS_WRITE));
const limiter = (max: number) => rateLimit({
  windowMs: 60000, max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req as AuthRequest).user.id,
  message: { success: false, message: "Too many import requests. Try again in a minute." },
});
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: VENDOR_IMPORT_MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => /\.(csv|xlsx)$/i.test(file.originalname)
    ? cb(null, true) : cb(new AppError("Choose a CSV or XLSX file.", 415)),
});
function parseUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, error => {
    if (error instanceof multer.MulterError) {
      next(new AppError(error.code === "LIMIT_FILE_SIZE" ? "File exceeds 3 MB." : "Invalid upload.", error.code === "LIMIT_FILE_SIZE" ? 413 : 422));
    } else next(error);
  });
}
router.get("/import/template.xlsx", asyncHandler(async (_req: Request, res: Response) => {
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .attachment("supportmi-vendors-template.xlsx").send(await buildVendorWorkbook());
}));
router.get("/import/template.csv", (_req, res) => {
  res.type("text/csv").attachment("supportmi-vendors-template.csv").send(buildVendorCsv());
});
router.get("/import/example.csv", (_req, res) => {
  res.type("text/csv").attachment("supportmi-vendors-example.csv").send(buildVendorCsv(true));
});
router.post("/import/preview", limiter(10), parseUpload, asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw new AppError("Choose a file to upload.", 422);
  const data = await previewVendorImport(req.file, (req as AuthRequest).user);
  res.json({ success: true, data });
}));
router.post("/import/validate", limiter(60), validate(vendorImportRowsDto), asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await validateVendorImport(req.body.rows, (req as AuthRequest).user) });
}));
router.post("/import", limiter(5), validate(vendorImportCommitDto), asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await importVendors(req.body, (req as AuthRequest).user) });
}));
export default router;
