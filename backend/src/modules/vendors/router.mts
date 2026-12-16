import { Router, type Request, type Response } from "express";
import asyncHandler from "@/lib/asyncHandler.mts";
import authMiddleware, { requirePermission, requireRole, type AuthRequest } from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { vendorService } from "./service.mts";
import vendorImportRouter from "./import-router.mts";

const router = Router();

router.use(authMiddleware, requireRole("ORG_ADMIN", "EMPLOYEE"));
router.use(vendorImportRouter);

router.get(
  "/",
  requirePermission(P.VENDORS_READ, P.TICKETS_ASSIGN_VENDOR),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await vendorService.list((req as AuthRequest).user, {
      isActive: req.query.isActive as string | undefined,
      search: req.query.search as string | undefined,
    });
    res.json({ success: true, data });
  }),
);

router.get(
  "/:id",
  requirePermission(P.VENDORS_READ),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await vendorService.getById((req as AuthRequest).user, String(req.params.id));
    res.json({ success: true, data });
  }),
);

router.post(
  "/",
  requirePermission(P.VENDORS_WRITE),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await vendorService.create((req as AuthRequest).user, req.body, req.ip);
    res.status(201).json({ success: true, data });
  }),
);

router.patch(
  "/:id",
  requirePermission(P.VENDORS_WRITE),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await vendorService.update((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

router.delete(
  "/:id",
  requirePermission(P.VENDORS_WRITE),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await vendorService.deactivate((req as AuthRequest).user, String(req.params.id), req.ip);
    res.json({ success: true, data });
  }),
);

export default router;
