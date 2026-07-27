import { Router } from "express";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import orgStructureService from "./service.mts";
import {
  CreateDepartmentDto,
  IdParamDto,
  OrgStructureListQueryDto,
  UpdateDepartmentDto,
} from "./dto.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import type { OrgStructureListQueryDtoType } from "./dto.mts";

const router = Router();
router.use(authMiddleware, requireRole("ORG_ADMIN", "EMPLOYEE"));

function paramId(req: { params: Record<string, string | string[]> }): string {
  const id = req.params.id;
  return Array.isArray(id) ? id[0] : id;
}

// ── Departments ──────────────────────────────────────────────────────────────

router.get(
  "/departments",
  requirePermission(P.DEPARTMENTS_READ, P.SETTINGS_READ),
  validate(OrgStructureListQueryDto, "query"),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.listDepartments(
      (req as AuthRequest).user,
      req.parsedQuery as OrgStructureListQueryDtoType,
    );
    res.json({ success: true, data });
  }),
);

router.post(
  "/departments",
  requirePermission(P.DEPARTMENTS_WRITE),
  validate(CreateDepartmentDto),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.createDepartment(
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    res.status(201).json({ success: true, data });
  }),
);

router.patch(
  "/departments/:id",
  requirePermission(P.DEPARTMENTS_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateDepartmentDto),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.updateDepartment(
      paramId(req),
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    res.json({ success: true, data });
  }),
);

router.delete(
  "/departments/:id",
  requirePermission(P.DEPARTMENTS_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.deleteDepartment(
      paramId(req),
      (req as AuthRequest).user,
      req.ip,
    );
    res.json({ success: true, data });
  }),
);

export default router;
