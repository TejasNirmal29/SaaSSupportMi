import { Request, Response } from "express";
import orgRoleService from "./service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import type { CreateOrgRoleDtoType, UpdateOrgRoleDtoType } from "./dto.mts";

class OrgRoleController {
  list = async (req: Request, res: Response) => {
    const data = await orgRoleService.list((req as AuthRequest).user);
    HttpResponse.ok(res, data, "Roles fetched");
  };

  permissionsCatalog = async (_req: Request, res: Response) => {
    const data = await orgRoleService.getPermissionsCatalog();
    HttpResponse.ok(res, data, "Permissions catalog");
  };

  create = async (req: Request, res: Response) => {
    const data = await orgRoleService.create(
      req.body as CreateOrgRoleDtoType,
      (req as AuthRequest).user,
    );
    HttpResponse.created(res, data, "Role created");
  };

  update = async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateOrgRoleDtoType;
    const actor = (req as AuthRequest).user;

    const role = await orgRoleService.list(actor);
    const existing = role.find((r) => r.id === id);
    const data =
      existing?.isBuiltIn && (body.permissions || body.portalAccess !== undefined)
        ? await orgRoleService.updateBuiltInPermissions(
            id,
            body.permissions ?? existing.permissions,
            actor,
            body.ticketVisibility,
            body.portalAccess,
          )
        : await orgRoleService.update(id, body, actor);

    HttpResponse.ok(res, data, "Role updated");
  };

  remove = async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const data = await orgRoleService.remove(id, (req as AuthRequest).user);
    HttpResponse.ok(res, data, "Role deleted");
  };
}

export default new OrgRoleController();
