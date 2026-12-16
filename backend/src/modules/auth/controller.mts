import { logCompletedLogin } from "./loginAudit.mts";
import { finishPasswordLogin } from "./security.mts";
import { matchOrgCredentials, createOrgSelection, consumeOrgSelection } from "./orgLoginSelection.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { Request, Response } from "express";
import authService from "./service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import type {
  LoginDtoType,
  ForgotPasswordDtoType,
  ResetPasswordDtoType,
  ChangePasswordDtoType,
} from "./dto.mts";

async function completePasswordLogin<T extends { token: string }>(result: T, req: Request) {
  const response = await finishPasswordLogin(result, req);
  if ("token" in response) await logCompletedLogin(response.token, req.ip);
  return response;
}

class AuthController {
  loginAsOrgMember = async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    if (!req.body.orgSlug) {
      const matches = await matchOrgCredentials(req.body.email, req.body.password);
      if (!matches.length) throw new AppError("Invalid credentials", 401);
      if (matches.length > 1) {
        HttpResponse.ok(res, await createOrgSelection(matches, req), "Select your organization");
        return;
      }
      const result = await authService.loginVerifiedOrgAccount(matches[0].id, matches[0].tokenVersion);
      HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
      return;
    }
    const result = await authService.loginAsOrgMember(
      req.body as LoginDtoType,
      req.ip,
    );
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
  };

  selectOrganization = async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    const account = await consumeOrgSelection(req.body.challenge, req.body.userId);
    const result = await authService.loginVerifiedOrgAccount(account.id, account.tokenVersion);
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
  };

  loginAsPlatformAdmin = async (req: Request, res: Response) => {
    const result = await authService.loginAsPlatformAdmin(
      req.body as LoginDtoType,
      req.ip,
    );
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
  };

  loginAsSuperAdmin = async (req: Request, res: Response) => {
    const result = await authService.loginAsSuperAdmin(
      req.body as LoginDtoType,
      req.ip,
    );
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
  };

  loginAsTechnician = async (req: Request, res: Response) => {
    const result = await authService.loginAsTechnician(
      req.body as LoginDtoType,
      req.ip,
    );
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Login successful");
  };

  clockInTechnician = async (req: Request, res: Response) => {
    const dto = req.body as LoginDtoType;
    const ip = req.ip;
    const result = await authService.clockInTechnician(dto, ip);
    HttpResponse.ok(res, await completePasswordLogin(result, req), "Clock-in successful");
  };

  clockOutTechnician = async (req: Request, res: Response) => {
    const result = await authService.clockOutTechnician(
      (req as AuthRequest).user.id,
      (req as AuthRequest).user,
       req.ip,
    );
    HttpResponse.ok(res, result, "Clocked out successfully");
  };

  forgotPassword = async (req: Request, res: Response) => {
    const result = await authService.forgotPassword(
      req.body as ForgotPasswordDtoType,
    );
    HttpResponse.ok(res, null, result.message);
  };

  resetPassword = async (req: Request, res: Response) => {
    const result = await authService.resetPassword(
      req.body as ResetPasswordDtoType,
    );
    HttpResponse.ok(res, null, result.message);
  };

  changePassword = async (req: Request, res: Response) => {
    const result = await authService.changePassword(
      req.body as ChangePasswordDtoType,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, null, result.message);
  };

  getOrgBySlug = async (req: Request, res: Response) => {
    const { slug } = req.params as { slug: string };
    const org = await authService.getOrgBySlug(slug);
    HttpResponse.ok(res, org, "Organization resolved");
  };

  getSession = async (req: Request, res: Response) => {
    const result = await authService.getSession((req as AuthRequest).user);
    HttpResponse.ok(res, result, "Session fetched");
  };
}

export default new AuthController();
