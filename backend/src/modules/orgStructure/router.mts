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
  CreateBranchDto,
  IdParamDto,
  OrgStructureListQueryDto,
  UpdateDepartmentDto,
  UpdateBranchDto,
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
  requirePermission(P.DEPARTMENTS_READ, P.SETTINGS_READ, P.TICKETS_CREATE),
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

// ── Branches (office / location scope) ───────────────────────────────────────

/** Header switcher — any org member; returns own/all branches + canViewAll */
router.get(
  "/branches/me",
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.getMyBranches(
      (req as AuthRequest).user,
    );
    // console.log("data : ",data);
    
    res.json({ success: true, data });
  }),
);

router.get(
  "/branches",
  requirePermission(P.BRANCHES_READ, P.SETTINGS_READ, P.TICKETS_CREATE),
  validate(OrgStructureListQueryDto, "query"),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.listBranches(
      (req as AuthRequest).user,
      req.parsedQuery as OrgStructureListQueryDtoType,
    );
    res.json({ success: true, data });
  }),
);

router.post(
  "/branches",
  requirePermission(P.BRANCHES_WRITE),
  validate(CreateBranchDto),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.createBranch(
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    res.status(201).json({ success: true, data });
  }),
);

router.patch(
  "/branches/:id",
  requirePermission(P.BRANCHES_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateBranchDto),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.updateBranch(
      paramId(req),
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    res.json({ success: true, data });
  }),
);

router.delete(
  "/branches/:id",
  requirePermission(P.BRANCHES_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await orgStructureService.deleteBranch(
      paramId(req),
      (req as AuthRequest).user,
      req.ip,
    );
    res.json({ success: true, data });
  }),
);

export default router;
