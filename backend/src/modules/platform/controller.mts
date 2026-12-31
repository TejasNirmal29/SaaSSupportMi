import { Request, Response } from "express";
import platformService from "./service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { PlanPricePreviewDto } from "./dto.mts";
import type {
  CreateOrganizationDtoType,
  UpdateOrganizationDtoType,
  CreatePlanDtoType,
  UpdatePlanDtoType,
  EnterpriseQuoteStatusDto,
  CreatePlatformOperatorDtoType,
  UpdatePlatformOperatorDtoType,
  PlatformAuditQueryDtoType,
  CreateEnterprisePlanOfferDtoType,
  UpdateEnterprisePlanOfferDtoType,
} from "./dto.mts";

class PlatformController {
  getDashboard = async (_req: Request, res: Response) => {
    const data = await platformService.getDashboard();
    HttpResponse.ok(res, data, "Platform dashboard");
  };

  listPlans = async (_req: Request, res: Response) => {
    const plans = await platformService.listPlans();
    HttpResponse.ok(res, plans, "Plans retrieved");
  };

  planPricePreview = async (req: Request, res: Response) => {
    const input = PlanPricePreviewDto.parse(req.query);
    HttpResponse.ok(res, await platformService.planPricePreview(input), "Plan price preview");
  };

  listEnterpriseQuotes = async (_req: Request, res: Response) => {
    HttpResponse.ok(res, await platformService.listEnterpriseQuotes(), "Enterprise quote requests");
  };

  updateEnterpriseQuoteStatus = async (req: Request, res: Response) => {
    const body = req.body as { status: string };
    HttpResponse.ok(res, await platformService.updateEnterpriseQuoteStatus(String(req.params.id), body.status), "Quote request updated");
  };

  listEnterpriseOffers = async (_req: Request, res: Response) => {
    HttpResponse.ok(res, await platformService.listEnterpriseOffers(), "Enterprise offers");
  };

  createEnterpriseOffer = async (req: Request, res: Response) => {
    const offer = await platformService.createEnterpriseOffer(req.body as CreateEnterprisePlanOfferDtoType, (req as AuthRequest).user);
    HttpResponse.created(res, offer, "Enterprise offer created");
  };

  updateEnterpriseOffer = async (req: Request, res: Response) => {
    const offer = await platformService.updateEnterpriseOffer(String(req.params.id), req.body as UpdateEnterprisePlanOfferDtoType, (req as AuthRequest).user);
    HttpResponse.ok(res, offer, "Enterprise offer updated");
  };

  createPlan = async (req: Request, res: Response) => {
    const plan = await platformService.createPlan(
      req.body as CreatePlanDtoType,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, plan, "Plan created");
  };

  updatePlan = async (req: Request, res: Response) => {
    const plan = await platformService.updatePlan(
      String(req.params.code),
      req.body as UpdatePlanDtoType,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, plan, "Plan updated");
  };

  syncPlanRazorpayMappings = async (req: Request, res: Response) => {
    const result = await platformService.syncPlanRazorpayMappings(
      String(req.params.code),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, result, "Razorpay plan mappings synchronized");
  };

  listOrganizations = async (_req: Request, res: Response) => {
    const orgs = await platformService.listOrganizations();
    HttpResponse.ok(res, orgs, "Organizations retrieved");
  };

  getOrganization = async (req: Request, res: Response) => {
    const org = await platformService.getOrganization(req.params.id as string);
    HttpResponse.ok(res, org, "Organization retrieved");
  };

  createOrganization = async (req: Request, res: Response) => {
    const org = await platformService.createOrganization(
      req.body as CreateOrganizationDtoType,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, org, "Organization created");
  };

  updateOrganization = async (req: Request, res: Response) => {
    const org = await platformService.updateOrganization(
      req.params.id as string,
      req.body as UpdateOrganizationDtoType,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, org, "Organization updated");
  };

  suspendOrganization = async (req: Request, res: Response) => {
    const org = await platformService.suspendOrganization(
      req.params.id as string,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, org, "Organization suspended");
  };

  activateOrganization = async (req: Request, res: Response) => {
    const org = await platformService.activateOrganization(
      req.params.id as string,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, org, "Organization activated");
  };

  assignPlan = async (req: Request, res: Response) => {
    const { planCode, subscriptionEndsOn, billingInterval, currency, billingMode, forcePlanOverride } = req.body as {
      planCode: string;
      subscriptionEndsOn?: string | null;
      billingInterval: string; currency: string; billingMode: "unpaid" | "platform_managed"; forcePlanOverride: boolean;
    };
    const org = await platformService.assignPlan(
      req.params.id as string,
      planCode,
      subscriptionEndsOn,
      (req as AuthRequest).user,
      req.ip,
      { billingInterval, currency, billingMode, forcePlanOverride },
    );
    HttpResponse.ok(res, org, "Plan assigned");
  };

  listOperators = async (_req: Request, res: Response) => {
    const operators = await platformService.listOperators();
    HttpResponse.ok(res, operators, "Platform admins retrieved");
  };

  createOperator = async (req: Request, res: Response) => {
    const operator = await platformService.createOperator(
      req.body as CreatePlatformOperatorDtoType,
    );
    HttpResponse.created(res, operator, "Platform admin created");
  };

  updateOperator = async (req: Request, res: Response) => {
    const operator = await platformService.updateOperator(
      req.params.id as string,
      req.body as UpdatePlatformOperatorDtoType,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, operator, "Platform admin updated");
  };

  toggleOperator = async (req: Request, res: Response) => {
    const operator = await platformService.toggleOperator(
      req.params.id as string,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, operator, "Platform admin status updated");
  };

  listAuditLogs = async (req: Request, res: Response) => {
    const result = await platformService.listAuditLogs(
      ((req as any).parsedQuery as PlatformAuditQueryDtoType) ??
        (req.query as unknown as PlatformAuditQueryDtoType),
    );
    HttpResponse.ok(res, result, "Audit logs retrieved");
  };

  getAuditLog = async (req: Request, res: Response) => {
    const row = await platformService.getAuditLog(req.params.id as string);
    HttpResponse.ok(res, row, "Audit log retrieved");
  };
}

export default new PlatformController();
