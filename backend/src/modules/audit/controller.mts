import { Request, Response } from "express";
import HttpResponse from "@/utils/response.mts";
import auditService from "./service.mts";
import type { AuditLogListQueryDtoType, IdParamDtoType } from "./dto.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";

function parsedQuery<T>(req: Request): T {
  return (
    ((req as any).parsedQuery as T | undefined) ?? (req.query as unknown as T)
  );
}

function parsedParams<T>(req: Request): T {
  return (
    ((req as any).parsedParams as T | undefined) ?? (req.params as unknown as T)
  );
}

class AuditController {
  getAuditLogs = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<AuditLogListQueryDtoType>(req);
    const result = await auditService.getAuditLogs(
      query,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "Audit logs fetched successfully");
  };

  getAuditLogById = async (req: Request, res: Response): Promise<void> => {
    const params = parsedParams<IdParamDtoType>(req);
    const result = await auditService.getAuditLogById(
      params.id,
      (req as AuthRequest).user,
    );

    if (!result) {
      res.status(404).json({ success: false, message: "Audit log not found" });
      return;
    }

    HttpResponse.ok(res, result, "Audit log fetched successfully");
  };
}

export default new AuditController();
