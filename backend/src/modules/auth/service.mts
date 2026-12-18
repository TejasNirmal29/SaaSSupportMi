// src/modules/auth/service.mts
import BcryptService from "@/lib/brcypt.mts";
import JWTService, {
  TokenExpiredAuthError,
  TokenInvalidAuthError,
  passwordResetExpiryLabel,
  type JWTPayload,
  type PasswordResetTokenPayload,
  type PlanFeatures,
} from "@/lib/jwt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import MailService from "@/utils/mailer.mts";
import authRepository from "./repository.mts";
import { buildGreeting } from "./greeting.mts";
import type {
  LoginResult,
  TechnicianLoginResult,
  ForgotPasswordResult,
  ResetPasswordResult,
  ChangePasswordResult,
  ClockOutResult,
  IAdminAuthUser,
  IAuthUserWithPassword,
} from "./interface.mts";
import type {
  LoginDtoType,
  ForgotPasswordDtoType,
  ResetPasswordDtoType,
  ChangePasswordDtoType,
} from "./dto.mts";
import { AuditAction, ActorType } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import { isOrganizationBillingOnly, resolveOrgPlanContext } from "@/lib/orgContext.mts";
import { resolvePermissionsFromOrgRole } from "@/lib/permissions.mts";
import type { Role, SuperAdminLevel } from "@prisma/client.ts";
import { notifyAccountSecurity } from "./securityAlerts.mts";
import { verifyRecoveryReauthentication } from "./security.mts";
async function resolveOrganizationIdFromSlug(
  orgSlug: string | undefined,
  required: boolean,
): Promise<string | undefined> {
  if (!orgSlug) {
    if (required) {
      throw new AppError("Organization code is required", 400);
    }
    return undefined;
  }

  const org = await authRepository.findOrganizationBySlug(orgSlug);
  if (!org || org.status === "SUSPENDED") {
    throw new AppError("Invalid credentials", 401);
  }
  return org.id;
}

async function assertUserBelongsToOrg(
  organizationId: string | null | undefined,
  expectedOrgId: string | undefined,
): Promise<void> {
  if (!expectedOrgId) return;
  if (!organizationId || organizationId !== expectedOrgId) {
    throw new AppError("Invalid credentials", 401);
  }
}

type OrgRoleSnap = {
  id: string;
  name: string;
  slug: string;
  permissions: string[];
  ticketVisibility?: import("@prisma/client.ts").TicketVisibility;
  portalAccess?: boolean;
  baseRole?: string;
} | null;

function assertOrgRoleAllowsPortal(
  orgRole: { portalAccess?: boolean | null; name?: string } | null | undefined,
): void {
  if (orgRole && orgRole.portalAccess === false) {
    throw new AppError(
      `Portal access is disabled for role "${orgRole.name ?? "assigned"}". Contact your admin.`,
      403,
    );
  }
}

function agentLoginUser(user: IAuthUserWithPassword) {
  const employeeId = user.employeeId ?? "";
  return {
    id: user.id,
    employeeId,
    techId: employeeId,
    name: user.name,
  };
}

function buildJwtPayload(input: {
  id: string;
  name: string;
  role: Role;
  isSystemAdmin: boolean;
  superAdminLevel: SuperAdminLevel | null;
  tokenVersion: number;
  organizationId: string | null;
  planCode: string | null;
  features: PlanFeatures | null;
  orgRole?: OrgRoleSnap;
}): JWTPayload {
  const rbac = resolvePermissionsFromOrgRole(
    input.orgRole ?? null,
    input.role,
    input.isSystemAdmin,
  );
  return {
    id: input.id,
    name: input.name,
    role: input.role,
    isSystemAdmin: input.isSystemAdmin,
    superAdminLevel: input.superAdminLevel,
    tokenVersion: input.tokenVersion,
    organizationId: input.organizationId,
    planCode: input.planCode,
    features: input.features,
    orgRoleId: rbac.orgRoleId,
    orgRoleName: rbac.orgRoleName,
    orgRoleSlug: rbac.orgRoleSlug,
    permissions: rbac.permissions,
    ticketVisibility: rbac.ticketVisibility,
  };
}

function getResetBaseUrl(): string {
  const explicit = process.env.FRONTEND_RESET_PASSWORD_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  return appPublicUrl("/reset-password");
}

class AuthService {
  /** Build a session only for an account already verified by the password or selection flow. */
  async loginVerifiedOrgAccount(id: string, tokenVersion: number) {
    const user = await authRepository.findUserById(id);
    if (!user || !user.isActive || user.mustSetPassword || !user.organizationId ||
        user.tokenVersion !== tokenVersion || !["ORG_ADMIN", "EMPLOYEE"].includes(user.role) ||
        user.orgRole?.portalAccess === false) throw new AppError("Invalid credentials", 401);
    const org = await resolveOrgPlanContext(user.organizationId);
    const payload = buildJwtPayload({ id: user.id, name: user.name, role: user.role,
      isSystemAdmin: user.isSystemAdmin, superAdminLevel: user.superAdminLevel, tokenVersion,
      organizationId: org.organizationId, planCode: org.planCode, features: org.features, orgRole: user.orgRole ?? null });
    return { token: JWTService.sign(payload), greeting: buildGreeting(user.name), user: {
      id: user.id, name: user.name, email: user.email, role: user.role, organizationId: user.organizationId,
      isSystemAdmin: user.isSystemAdmin,
      employeeId: user.employeeId, planCode: org.planCode, features: org.features,
      orgRoleId: payload.orgRoleId, orgRoleName: payload.orgRoleName, orgRoleSlug: payload.orgRoleSlug,
      permissions: payload.permissions, ticketVisibility: payload.ticketVisibility,
    } };
  }

  // ── Technician clock-in (public endpoint, accepts credentials) ──────────────
  //
  // This endpoint is for the clock-in terminal / kiosk flow — it validates
  // credentials and creates a clock log for today if one doesn't exist yet.
  // If the technician already clocked in (and out) today, the upsert is a
  // no-op and we reflect the current state in `clockedIn`.

  async clockInTechnician(
    dto: LoginDtoType,
    ip?: string,
  ): Promise<TechnicianLoginResult> {
    const orgId = await resolveOrganizationIdFromSlug(dto.orgSlug, true);
    const tech = await authRepository.findTechnicianByEmail(dto.email, orgId);
    if (!tech) throw new AppError("Invalid credentials", 401);
    if (!tech.isActive)
      throw new AppError("Account is deactivated", 403);
    assertOrgRoleAllowsPortal(tech.orgRole ?? null);

    const valid = await BcryptService.comparePassword(
      dto.password,
      tech.passwordHash,
    );
    if (!valid) throw new AppError("Invalid credentials", 401);
    if (tech.mustSetPassword) {
      throw new AppError("Set your password using the invitation link before signing in", 403);
    }

    const orgCtx = await resolveOrgPlanContext(tech.organizationId!);
    const tokenVersion = await authRepository.getUserTokenVersion(
      tech.id,
    );
    const jwtPayload = buildJwtPayload({
      id: tech.id,
      name: tech.name,
      role: tech.role,
      isSystemAdmin: false,
      superAdminLevel: null,
      tokenVersion,
      organizationId: orgCtx.organizationId,
      planCode: orgCtx.planCode,
      features: orgCtx.features,
      orgRole: tech.orgRole ?? null,
    });
    const token = JWTService.sign(jwtPayload);

    const agent = agentLoginUser(tech);
    return {
      token,
      user: {
        ...agent,
        role: tech.role,
        organizationId: tech.organizationId!,
        planCode: orgCtx.planCode,
        features: orgCtx.features,
        orgRoleId: jwtPayload.orgRoleId,
        orgRoleName: jwtPayload.orgRoleName,
        orgRoleSlug: jwtPayload.orgRoleSlug,
        permissions: jwtPayload.permissions,
        ticketVisibility: jwtPayload.ticketVisibility,
      },
      clockedIn: false,
      clockLog: undefined,
    };
  }

  // ── Platform Super Admin login ──────────────────────────────────────────────

  async loginAsPlatformAdmin(
    dto: LoginDtoType,
    ip?: string,
  ): Promise<LoginResult> {
    let user = await authRepository.findPlatformAdminByEmail(dto.email);
    let repairDriftedOperator = false;
    if (!user) {
      user = await authRepository.findDriftedPlatformOperatorByEmail(dto.email);
      repairDriftedOperator = !!user;
    }
    if (!user || (!repairDriftedOperator && user.role !== "PLATFORM_SUPER_ADMIN"))
      throw new AppError("Invalid credentials", 401);
    if (!user.isActive) throw new AppError("Account is deactivated", 403);

    const valid = await BcryptService.comparePassword(
      dto.password,
      user.passwordHash,
    );
    if (!valid) throw new AppError("Invalid credentials", 401);
    if (repairDriftedOperator) user = await authRepository.repairDriftedPlatformOperator(user.id);

    // Canonical platform SA has no org — repair drift so middleware stays consistent
    if (user.organizationId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { organizationId: null },
      });
      user.organizationId = null;
    }

    const tokenVersion = await authRepository.getUserTokenVersion(
      user.id,
    );
    const token = JWTService.sign(
      buildJwtPayload({
        id: user.id,
        name: user.name,
        role: user.role,
        isSystemAdmin: false,
        superAdminLevel: user.superAdminLevel ?? null,
        tokenVersion,
        organizationId: null,
        planCode: null,
        features: null,
        orgRole: null,
      }),
    );

    const { passwordHash: _, ...safeUser } = user;
    return {
      token,
      user: {
        ...safeUser,
        tokenVersion,
        planCode: null,
        features: null,
      } as IAdminAuthUser,
      greeting: buildGreeting(user.name),
    };
  }

  // ── Unified org login (admin + employee) ────────────────────────────────────

  async loginAsOrgMember(
    dto: LoginDtoType,
    ip?: string,
  ): Promise<LoginResult | TechnicianLoginResult> {
    const orgId = await resolveOrganizationIdFromSlug(dto.orgSlug, true);
    if (!orgId) throw new AppError("Invalid credentials", 401);

    const orgUser = await authRepository.findUserByEmailInOrg(dto.email, orgId);
    if (!orgUser) throw new AppError("Invalid credentials", 401);

    // Legacy role reconciliation must never run for an unauthenticated caller.
    if (!await BcryptService.comparePassword(dto.password, orgUser.passwordHash))
      throw new AppError("Invalid credentials", 401);

    // Portal is driven by User.role — repair drift vs OrgRole / owner flags
    const slug = orgUser.orgRole?.slug ?? "";
    const baseRole = orgUser.orgRole?.baseRole;
    const shouldBeOrgAdmin =
      baseRole === "ORG_ADMIN" ||
      orgUser.isSystemAdmin ||
      slug === "org-owner" ||
      slug === "administrator";

    if (shouldBeOrgAdmin && orgUser.role !== "ORG_ADMIN") {
      const asOwner = orgUser.isSystemAdmin || slug === "org-owner";
      await prisma.user.update({
        where: { id: orgUser.id },
        data: {
          role: "ORG_ADMIN",
          isSystemAdmin: asOwner,
          superAdminLevel: orgUser.superAdminLevel ?? "LEVEL_1",
        },
      });
      orgUser.role = "ORG_ADMIN";
      orgUser.isSystemAdmin = asOwner;
      if (!orgUser.superAdminLevel) orgUser.superAdminLevel = "LEVEL_1";
    } else if (
      !shouldBeOrgAdmin &&
      baseRole === "EMPLOYEE" &&
      orgUser.role === "ORG_ADMIN"
    ) {
      await prisma.user.update({
        where: { id: orgUser.id },
        data: {
          role: "EMPLOYEE",
          superAdminLevel: null,
          isSystemAdmin: false,
        },
      });
      orgUser.role = "EMPLOYEE";
      orgUser.isSystemAdmin = false;
      orgUser.superAdminLevel = null;
    }

    if (orgUser.role === "ORG_ADMIN") {
      return this.loginAsSuperAdmin(
        { ...dto, orgSlug: dto.orgSlug },
        ip,
        orgUser,
      );
    }
    if (orgUser.role === "EMPLOYEE") {
      return this.loginAsTechnician(
        { ...dto, orgSlug: dto.orgSlug },
        ip,
        orgUser,
      );
    }

    throw new AppError("Invalid credentials", 401);
  }

  // ── Org Admin login ─────────────────────────────────────────────────────────

  async loginAsSuperAdmin(
    dto: LoginDtoType,
    ip?: string,
    existingUser?: IAuthUserWithPassword,
  ): Promise<LoginResult> {
    const orgId = await resolveOrganizationIdFromSlug(dto.orgSlug, !!existingUser);
    const user =
      existingUser ??
      (orgId
        ? await authRepository.findUserByEmailInOrg(dto.email, orgId)
        : null);

    if (!user || user.role !== "ORG_ADMIN")
      throw new AppError("Invalid credentials", 401);
    if (!user.isActive) throw new AppError("Account is deactivated", 403);
    if (!user.organizationId)
      throw new AppError("Account is not linked to an organization", 403);
    assertOrgRoleAllowsPortal(
      (user as { orgRole?: OrgRoleSnap }).orgRole ?? null,
    );

    if (!existingUser) {
      const expectedOrgId = await resolveOrganizationIdFromSlug(
        dto.orgSlug,
        false,
      );
      await assertUserBelongsToOrg(user.organizationId, expectedOrgId);
    }

    const valid = await BcryptService.comparePassword(
      dto.password,
      user.passwordHash,
    );
    if (!valid) throw new AppError("Invalid credentials", 401);

    const orgCtx = await resolveOrgPlanContext(user.organizationId);
    const tokenVersion = await authRepository.getUserTokenVersion(
      user.id,
    );
    const jwtPayload = buildJwtPayload({
      id: user.id,
      name: user.name,
      role: user.role,
      isSystemAdmin: user.isSystemAdmin,
      superAdminLevel: user.superAdminLevel ?? null,
      tokenVersion,
      organizationId: orgCtx.organizationId,
      planCode: orgCtx.planCode,
      features: orgCtx.features,
      orgRole: (user as { orgRole?: OrgRoleSnap }).orgRole ?? null,
    });
    const token = JWTService.sign(jwtPayload);

    const { passwordHash: _, ...safeUser } = user;
    return {
      token,
      user: {
        ...safeUser,
        tokenVersion,
        planCode: orgCtx.planCode,
        features: orgCtx.features,
        orgRoleId: jwtPayload.orgRoleId,
        orgRoleName: jwtPayload.orgRoleName,
        orgRoleSlug: jwtPayload.orgRoleSlug,
        permissions: jwtPayload.permissions,
        ticketVisibility: jwtPayload.ticketVisibility,
      } as IAdminAuthUser,
      greeting: buildGreeting(user.name),
    };
  }

  // ── Technician app login ────────────────────────────────────────────────────
  //
  // This is the mobile app login — it does NOT create a clock log.
  // Clock-in is a separate intentional action in the app.
  // Audit action is LOGIN, not CLOCK_IN.

  async loginAsTechnician(
    dto: LoginDtoType,
    ip?: string,
    existingUser?: IAuthUserWithPassword,
  ): Promise<TechnicianLoginResult> {
    const orgId = await resolveOrganizationIdFromSlug(dto.orgSlug, true);
    const tech =
      existingUser ??
      (await authRepository.findTechnicianByEmail(dto.email, orgId));
    if (!tech) throw new AppError("Invalid credentials", 401);
    if (!tech.isActive)
      throw new AppError("Account is deactivated", 403);
    assertOrgRoleAllowsPortal(tech.orgRole ?? null);

    const valid = await BcryptService.comparePassword(
      dto.password,
      tech.passwordHash,
    );
    if (!valid) throw new AppError("Invalid credentials", 401);

    const orgCtx = await resolveOrgPlanContext(tech.organizationId!);
    const tokenVersion = await authRepository.getUserTokenVersion(
      tech.id,
    );
    const jwtPayload = buildJwtPayload({
      id: tech.id,
      name: tech.name,
      role: tech.role,
      isSystemAdmin: false,
      superAdminLevel: null,
      tokenVersion,
      organizationId: orgCtx.organizationId,
      planCode: orgCtx.planCode,
      features: orgCtx.features,
      orgRole: tech.orgRole ?? null,
    });
    const token = JWTService.sign(jwtPayload);

    const agent = agentLoginUser(tech);
    return {
      token,
      user: {
        ...agent,
        role: tech.role,
        organizationId: tech.organizationId!,
        planCode: orgCtx.planCode,
        features: orgCtx.features,
        orgRoleId: jwtPayload.orgRoleId,
        orgRoleName: jwtPayload.orgRoleName,
        orgRoleSlug: jwtPayload.orgRoleSlug,
        permissions: jwtPayload.permissions,
        ticketVisibility: jwtPayload.ticketVisibility,
      },
      clockedIn: false,
    };
  }

  // ── Technician clock-out ────────────────────────────────────────────────────

  async clockOutTechnician(
    technicianId: string,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ClockOutResult> {
    // Clock tracking removed — logout-only no-op for API compatibility
    const clockOut = new Date();
    void AuditService.log({
      action: AuditAction.LOGIN,
      entityType: "User",
      entityId: technicianId,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: technicianId,
      detail: { portal: "AGENT_PORTAL", note: "logout" },
      ipAddress: ip,
    }).catch(console.error);

    return { clockOut, hoursWorked: 0 };
  }

  // ── Forgot password ─────────────────────────────────────────────────────────

  async forgotPassword(
    dto: ForgotPasswordDtoType,
  ): Promise<ForgotPasswordResult> {
    const SAFE_MSG = "If that email exists, a reset link has been sent.";
    if (!dto.orgSlug || dto.useRecoveryEmail) {
      const accounts = await prisma.user.findMany({ where: {
        OR: [
          ...(!dto.useRecoveryEmail ? [{ email: { equals: dto.email, mode: "insensitive" as const } }] : []),
          { recoveryEmail: { equals: dto.email, mode: "insensitive" }, recoveryEmailVerifiedAt: { not: null } },
        ], isActive: true,
        role: { in: ["ORG_ADMIN", "EMPLOYEE"] }, organization: { status: { not: "SUSPENDED" } } },
        select: { id: true, email: true, name: true, tokenVersion: true, recoveryEmail: true,
          recoveryEmailVersion: true, organization: { select: { name: true } } } });
      for (const account of accounts) {
        const usingRecovery = account.email.trim().toLowerCase() !== dto.email &&
          account.recoveryEmail?.trim().toLowerCase() === dto.email;
        const token = JWTService.signPasswordResetToken({ userId: account.id, email: dto.email,
          actorType: "USER", tokenVersion: account.tokenVersion,
          ...(usingRecovery ? { recoveryEmailVersion: account.recoveryEmailVersion } : {}) });
        const link = `${getResetBaseUrl()}?token=${token}`;
        void MailService.sendPasswordReset(dto.email, `${account.name} (${account.organization?.name ?? "SupportMi"})`, link, passwordResetExpiryLabel())
          .catch(() => console.error("[mail] Password reset send failed."));
      }
      return { message: SAFE_MSG };
    }
    const organizationId = await authRepository.findOrganizationIdBySlug(
      dto.orgSlug,
    );
    const actor = organizationId
      ? await authRepository.findUserByIdentity(dto.email, organizationId)
      : null;
    const isAccountActive = !!actor && actor.isActive;

    if (isAccountActive && actor) {
      const token = JWTService.signPasswordResetToken({
        userId: actor.id,
        email: actor.email,
        actorType: "USER",
        tokenVersion: actor.tokenVersion,
      });

      const link = `${getResetBaseUrl()}?token=${token}`;
      const expiresIn = passwordResetExpiryLabel();

      void MailService.sendPasswordReset(actor.email, actor.name, link, expiresIn)
        .then(() => {
          console.info("[mail] Password reset message accepted by SMTP.");
        })
        .catch((err) => console.error("[mail] Password reset send failed:", err.message));
    }
    // Do not email unknown addresses (spam relay / enumeration via SMTP volume)

    return { message: SAFE_MSG };
  }

  async resetPassword(dto: ResetPasswordDtoType): Promise<ResetPasswordResult> {
    let payload: PasswordResetTokenPayload;
    try {
      payload = JWTService.verifyPasswordResetToken(dto.token);
    } catch (err) {
      if (
        err instanceof TokenExpiredAuthError ||
        err instanceof TokenInvalidAuthError
      ) {
        throw new AppError("Invalid or expired reset token", 401);
      }
      throw err;
    }

    const actorType = payload.actorType ?? "USER";
    // "TECHNICIAN" is a legacy alias — all portal actors are User rows now
    if (actorType !== "USER" && actorType !== "TECHNICIAN") {
      throw new AppError("Invalid reset request", 400);
    }

    const user =
      actorType === "TECHNICIAN"
        ? await authRepository.findTechnicianById(payload.sub)
        : await authRepository.findUserById(payload.sub);
    if (!user || user.id !== payload.sub)
      throw new AppError("Invalid reset request", 400);
    if (user.tokenVersion !== payload.tokenVersion) {
      throw new AppError("Invalid or expired reset token", 401);
    }

    const sameAsOld = await BcryptService.comparePassword(
      dto.password,
      user.passwordHash,
    );
    if (sameAsOld)
      throw new AppError(
        "New password must be different from current password",
        400,
      );

    const newHash = await BcryptService.hashPassword(dto.password);
    const updated = await authRepository.consumePasswordSetupToken(
      user.id,
      payload.tokenVersion,
      newHash,
      payload.recoveryEmailVersion === undefined ? undefined : { email: payload.email, version: payload.recoveryEmailVersion },
    );
    if (!updated) throw new AppError("Invalid or expired reset token", 401);
    void notifyAccountSecurity(user.id, "Your password was reset. All sessions have been signed out.");

    return { message: "Password reset successful" };
  }

  // ── Change password ─────────────────────────────────────────────────────────

  async changePassword(
    dto: ChangePasswordDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ChangePasswordResult> {
    const isEmployee = actor.role === "EMPLOYEE";

    const user = await authRepository.findUserById(actor.id);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    const proof = await verifyRecoveryReauthentication(user.id, dto.currentPassword, dto.mfaCode);
    if (proof.tokenVersion !== actor.tokenVersion) throw new AppError("Please sign in again", 401);

    if (dto.currentPassword === dto.password)
      throw new AppError(
        "New password must differ from current password",
        400,
      );

    const passwordHash = await BcryptService.hashPassword(dto.password);
    await prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: user.id, isActive: true, tokenVersion: proof.tokenVersion,
        passwordHash: proof.passwordHash, mfaSecret: proof.mfaSecret }, data: { passwordHash, tokenVersion: { increment: 1 } } });
      if (!changed.count) throw new AppError("Security settings changed. Please sign in again.", 409);
      await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    void notifyAccountSecurity(user.id, "Your password was changed.");

    void AuditService.log({
      action: isEmployee
        ? AuditAction.USER_UPDATED
        : AuditAction.ADMIN_UPDATED,
      entityType: "User",
      entityId: user.id,
      actorName: user.name,
      actorType: ActorType.USER,
      performedByUserId: user.id,
      detail: { action: "PASSWORD_CHANGED" },
      ipAddress: ip,
    }).catch(console.error);

    return { message: "Password changed successfully. Please log in again." };
  }

  async getOrgBySlug(slug: string) {
    const org = await authRepository.findOrganizationBySlug(slug);
    if (!org || org.status === "SUSPENDED") {
      throw new AppError("Organization not found", 404);
    }
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
    };
  }

  /** Fresh session context — plan/features/permissions from DB (not stale JWT). */
  async getSession(actor: JWTPayload) {
    const user = await authRepository.findUserById(actor.id);

    if (!user?.isActive) throw new AppError("Account is deactivated", 403);

    // Prefer DB role over JWT so portal UI recovers after role repairs
    const role = user.role;

    if (role === "PLATFORM_SUPER_ADMIN") {
      const { passwordHash: _, ...safeUser } = user;
      return {
        user: {
          ...safeUser,
          planCode: null,
          features: null,
          permissions: [],
          orgRoleId: null,
          orgRoleName: null,
          orgRoleSlug: null,
        },
      };
    }

    if (!user.organizationId) {
      throw new AppError("Account is not linked to an organization", 403);
    }

    const orgCtx = await resolveOrgPlanContext(user.organizationId);
    const rbac = resolvePermissionsFromOrgRole(
      (user as { orgRole?: OrgRoleSnap }).orgRole ?? null,
      role,
      user.isSystemAdmin,
    );

    if (role === "EMPLOYEE") {
      const agent = agentLoginUser(user);
      return {
        user: {
          ...agent,
          role,
          orgName: user?.organization?.name,
          organizationId: user.organizationId,
          planCode: orgCtx.planCode,
          features: orgCtx.features,
          isSystemAdmin: false,
          superAdminLevel: null,
          orgRoleId: rbac.orgRoleId,
          orgRoleName: rbac.orgRoleName,
          orgRoleSlug: rbac.orgRoleSlug,
          permissions: rbac.permissions,
          ticketVisibility: rbac.ticketVisibility,
        },
      };
    }

    const { passwordHash: _, ...safeUser } = user;
    return {
      user: {
        ...safeUser,
        planCode: orgCtx.planCode,
        billingOnly: role === "ORG_ADMIN" && user.isSystemAdmin
          ? await isOrganizationBillingOnly(user.organizationId) : false,
        features: orgCtx.features,
        orgRoleId: rbac.orgRoleId,
        orgRoleName: rbac.orgRoleName,
        orgRoleSlug: rbac.orgRoleSlug,
        permissions: rbac.permissions,
        ticketVisibility: rbac.ticketVisibility,
      },
    };
  }
}

export default new AuthService();
