import { Request, Response } from "express";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import helpdeskService from "./service.mts";
import type {
  UpdateTicketSettingsDtoType,
  CreateSavedViewDtoType,
  UpdateSavedViewDtoType,
  CreateCannedResponseDtoType,
  UpdateCannedResponseDtoType,
  IdParamDtoType,
} from "./dto.mts";
import { P } from "@/lib/permissions.mts";

function getParsedParams<T>(req: Request): T {
  return ((req as AuthRequest).parsedParams ??
    req.parsedParams) as unknown as T;
}
function getParsedBody<T>(req: Request): T {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (((req as any).parsedBody as T | undefined) ?? req.body) as T;
}

class HelpdeskController {
  getStats = async (req: Request, res: Response): Promise<void> => {
    const stats = await helpdeskService.getStats((req as AuthRequest).user);
    HttpResponse.ok(res, stats, "Helpdesk stats fetched successfully");
  };

  getTicketSettings = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as AuthRequest).user;
    const settings = await helpdeskService.getTicketSettings(actor);
    const canReadOrganizationSettings =
      (actor.role === "ORG_ADMIN" &&
        (actor.isSystemAdmin || actor.orgRoleSlug === "org-owner")) ||
      actor.permissions?.includes(P.SETTINGS_READ);
    const response = canReadOrganizationSettings
      ? settings
      : {
          externalVendor: { enabled: settings.externalVendor.enabled },
          ticketRules: settings.ticketRules,
        };
    HttpResponse.ok(res, response, "Ticket settings fetched successfully");
  };

  updateTicketSettings = async (req: Request, res: Response): Promise<void> => {
    const settings = await helpdeskService.updateTicketSettings(
      getParsedBody<UpdateTicketSettingsDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, settings, "Ticket settings updated successfully");
  };

  listSavedViews = async (req: Request, res: Response): Promise<void> => {
    const views = await helpdeskService.listSavedViews(
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, views, "Saved views fetched successfully");
  };

  createSavedView = async (req: Request, res: Response): Promise<void> => {
    const view = await helpdeskService.createSavedView(
      getParsedBody<CreateSavedViewDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.created(res, view, "Saved view created successfully");
  };

  updateSavedView = async (req: Request, res: Response): Promise<void> => {
    const view = await helpdeskService.updateSavedView(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<UpdateSavedViewDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, view, "Saved view updated successfully");
  };

  deleteSavedView = async (req: Request, res: Response): Promise<void> => {
    await helpdeskService.deleteSavedView(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, null, "Saved view deleted successfully");
  };

  listCannedResponses = async (req: Request, res: Response): Promise<void> => {
    const items = await helpdeskService.listCannedResponses(
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, items, "Canned responses fetched successfully");
  };

  createCannedResponse = async (req: Request, res: Response): Promise<void> => {
    const item = await helpdeskService.createCannedResponse(
      getParsedBody<CreateCannedResponseDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.created(res, item, "Canned response created successfully");
  };

  updateCannedResponse = async (req: Request, res: Response): Promise<void> => {
    const item = await helpdeskService.updateCannedResponse(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<UpdateCannedResponseDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, item, "Canned response updated successfully");
  };

  deleteCannedResponse = async (req: Request, res: Response): Promise<void> => {
    await helpdeskService.deleteCannedResponse(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, null, "Canned response deleted successfully");
  };
}

export default new HelpdeskController();
