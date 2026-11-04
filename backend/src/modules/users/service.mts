import { prisma } from "@/lib/prisma.mts";
import BcryptService from "@/lib/brcypt.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { AuditAction, ActorType, Role, Prisma } from "@prisma/client.ts";
import userRepository from "./repository.mts";
import type {
  CreateUserDtoType,
  UpdateUserDtoType,
  UpdateUserProfileDtoType,
  UserListQueryDtoType,
  BulkCreateUserDtoType,
  BulkSendCredentialsDtoType,
} from "./dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import type { IOrgUser, OrgUserFilters } from "./interface.mts";
import MailService from "@/utils/mailer.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import {
  assertCanAddAgent,
  assertCanAddOrgAdmin,
  assertFeature,
  requireOrganizationId,
} from "@/lib/planLimits.mts";
import { getDefaultOrgRoleId } from "@/lib/orgRoleSeed.mts";
import { assertOrgOwnership } from "@/lib/orgGuard.mts";
import crypto from "crypto";

type BranchAccessInput = {
  branchId?: string | null;
  primaryBranchId?: string | null;
  branchIds?: string[];
};

/** Normalize assigned branches + primary; primary must be in assigned list. */
function resolveBranchAccess(input: BranchAccessInput): {
  branchIds: string[];
  primaryBranchId: string | null;
} {
  const assigned = [...new Set((input.branchIds ?? []).filter(Boolean))];
  let primary =
    input.primaryBranchId ?? input.branchId ?? assigned[0] ?? null;

  if (primary && assigned.length === 0) {
    assigned.push(primary);
  }
  if (primary && !assigned.includes(primary)) {
    throw new AppError("Primary branch must be one of the assigned branches", 422);
  }
  if (!primary && assigned.length) {
    primary = assigned[0];
  }
  return { branchIds: assigned, primaryBranchId: primary };
}

async function assertBranchesInOrg(
  branchIds: string[],
  organizationId: string,
): Promise<void> {
  if (!branchIds.length) return;
  const found = await prisma.branch.findMany({
    where: { organizationId, id: { in: branchIds }, isActive: true },
    select: { id: true },
  });
  if (found.length !== branchIds.length) {
    throw new AppError("One or more branches were not found", 404);
  }
}

async function ensureDefaultBranch(
  organizationId: string,
  access: ReturnType<typeof resolveBranchAccess>,
): Promise<ReturnType<typeof resolveBranchAccess>> {
  if (access.branchIds.length) return access;
  const branches = await prisma.branch.findMany({
    where: { organizationId, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, code: true },
  });
  const branch = branches.find((item) => item.code === "HQ") ?? branches[0];
  if (!branch) throw new AppError("Create an active branch first", 409);
  return { branchIds: [branch.id], primaryBranchId: branch.id };
}

async function syncBranchMemberships(
  tx: Prisma.TransactionClient,
  userId: string,
  branchIds: string[],
  primaryBranchId: string | null,
): Promise<void> {
  await tx.branchMembership.deleteMany({ where: { userId } });
  if (!branchIds.length) return;
  await tx.branchMembership.createMany({
    data: branchIds.map((branchId) => ({
      userId,
      branchId,
      isPrimary: branchId === primaryBranchId,
    })),
  });
}

/** Allow EMPLOYEE or ORG_ADMIN org roles (not platform / not org-owner). */
async function assertAssignableMemberRole(
  orgRoleId: string,
  organizationId: string,
): Promise<{ id: string; baseRole: Role; slug: string; portalAccess: boolean }> {
  const role = await prisma.orgRole.findFirst({
    where: { id: orgRoleId, organizationId },
    select: { id: true, baseRole: true, slug: true, portalAccess: true },
  });
  if (!role) throw new AppError("Role not found", 404);
  if (role.baseRole !== Role.EMPLOYEE && role.baseRole !== Role.ORG_ADMIN) {
    throw new AppError("Invalid role for organization users", 422);
  }
  if (role.slug === "org-owner") {
    throw new AppError("Cannot assign org-owner role from Users", 422);
  }
  return {
    ...role,
    portalAccess: role.portalAccess !== false,
  };
}

class UserService {
  async getOptions(actor: JWTPayload) {
    const rows = await userRepository.getOptions(
      requireOrganizationId(actor.organizationId),
    );
    return rows.map((r) => ({ id: r.id, fullName: r.name }));
  }

  async getAll(query: UserListQueryDtoType, actor: JWTPayload) {
    return userRepository.findAll({
      ...query,
      organizationId: requireOrganizationId(actor.organizationId),
    });
  }

  async getById(id: string, actor: JWTPayload) {
    const user = await userRepository.findById(id);
    if (!user) throw new AppError("User not found", 404);
    assertOrgOwnership(user.organizationId, actor);
    return user;
  }

  async create(dto: CreateUserDtoType, actor: JWTPayload, ip?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);

    const exists = await userRepository.findByEmailOrPhone(
      dto.email,
      dto.phone,
      organizationId,
    );
    if (exists) throw new AppError("Email or phone already in use", 409);

    const agentRoleId =
      dto.orgRoleId ?? (await getDefaultOrgRoleId(organizationId, "agent"));
    if (!agentRoleId) {
      throw new AppError("Role & permissions assignment is required", 422);
    }
    const role = await assertAssignableMemberRole(agentRoleId, organizationId);

    let plainPassword = dto.password?.trim();
    if (role.portalAccess) {
      if (!plainPassword || plainPassword.length < 8) {
        throw new AppError(
          "Portal password is required (min 8 characters) because this role can sign in",
          422,
        );
      }
    } else if (!plainPassword) {
      // No portal login — store a random unusable credential
      plainPassword = crypto.randomBytes(32).toString("hex");
    }

    const passwordHash = await BcryptService.hashPassword(plainPassword);
    const idPrefix = role.baseRole === Role.ORG_ADMIN ? "ADM" : "EMP";

    if (dto.departmentId) {
      const dept = await prisma.department.findFirst({
        where: { id: dto.departmentId, organizationId },
        select: { id: true },
      });
      if (!dept) throw new AppError("Department not found", 404);
    }

    const branchAccess = await ensureDefaultBranch(organizationId, resolveBranchAccess({
      branchId: dto.branchId,
      primaryBranchId: dto.primaryBranchId,
      branchIds: dto.branchIds,
    }));
    await assertBranchesInOrg(branchAccess.branchIds, organizationId);
    if (branchAccess.branchIds.length > 1) {
      await assertFeature(organizationId, "multiBranch");
    }

    const created = await prisma.$transaction(async (tx) => {
      if (role.baseRole === Role.ORG_ADMIN) {
        await assertCanAddOrgAdmin(organizationId, tx);
      } else {
        await assertCanAddAgent(organizationId, 1, tx);
      }
      const counter = await tx.idCounter.upsert({
        where: {
          organizationId_prefix: { organizationId, prefix: idPrefix },
        },
        update: { lastValue: { increment: 1 } },
        create: { organizationId, prefix: idPrefix, lastValue: 1 },
        select: { lastValue: true },
      });
      const employeeId = `${idPrefix}-${String(counter.lastValue).padStart(4, "0")}`;

      const user = await tx.user.create({
        data: {
          employeeId,
          name: dto.fullName,
          phone: dto.phone,
          email: dto.email,
          city: dto.city,
          address: dto.address,
          passwordHash,
          joinDate: dto.joinDate,
          dob: dto.dob,
          organizationId,
          orgRoleId: agentRoleId ?? undefined,
          departmentId: dto.departmentId ?? null,
          branchId: branchAccess.primaryBranchId,
          role: role.baseRole,
          ...(role.baseRole === Role.ORG_ADMIN
            ? { superAdminLevel: "LEVEL_1", isSystemAdmin: false }
            : {}),
        },
        select: {
          id: true,
          employeeId: true,
          email: true,
        },
      });

      await syncBranchMemberships(
        tx,
        user.id,
        branchAccess.branchIds,
        branchAccess.primaryBranchId,
      );

      return user;
    });

    void AuditService.log({
      action: AuditAction.USER_CREATED,
      entityType: "User",
      entityId: created.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: {
        employeeId: created.employeeId,
        techId: created.employeeId,
        email: created.email,
        role: role.baseRole,
      },
      ipAddress: ip,
    }).catch(console.error);

    return userRepository.findById(created.id);
  }

  async update(
    id: string,
    dto: UpdateUserDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    await this.getById(id, actor);

    if (dto.email || dto.phone) {
      const conflict = await userRepository.findByEmailOrPhone(
        dto.email ?? "",
        dto.phone ?? "",
        requireOrganizationId(actor.organizationId),
        id,
      );
      if (conflict) throw new AppError("Email or phone already in use", 409);
    }

    let nextRole: Awaited<ReturnType<typeof assertAssignableMemberRole>> | null =
      null;
    if (dto.orgRoleId !== undefined) {
      nextRole = await assertAssignableMemberRole(
        dto.orgRoleId,
        requireOrganizationId(actor.organizationId),
      );
    }

    if (dto.departmentId) {
      const dept = await prisma.department.findFirst({
        where: {
          id: dto.departmentId,
          organizationId: requireOrganizationId(actor.organizationId),
        },
        select: { id: true },
      });
      if (!dept) throw new AppError("Department not found", 404);
    }

    const touchBranches =
      dto.branchIds !== undefined ||
      dto.primaryBranchId !== undefined ||
      dto.branchId !== undefined;

    let branchAccess: ReturnType<typeof resolveBranchAccess> | null = null;
    if (touchBranches) {
      const current = await userRepository.findById(id);
      const existingIds =
        current?.branchIds ??
        (current?.branchId ? [current.branchId] : []);
      branchAccess = await ensureDefaultBranch(
        requireOrganizationId(actor.organizationId),
        resolveBranchAccess({
          branchIds:
            dto.branchIds !== undefined ? dto.branchIds : existingIds,
          primaryBranchId:
            dto.primaryBranchId !== undefined
              ? dto.primaryBranchId
              : dto.branchId !== undefined
                ? dto.branchId
                : (current?.primaryBranchId ?? current?.branchId ?? null),
          branchId: dto.branchId,
        }),
      );
      await assertBranchesInOrg(
        branchAccess.branchIds,
        requireOrganizationId(actor.organizationId),
      );
      if (branchAccess.branchIds.length > 1) {
        await assertFeature(
          requireOrganizationId(actor.organizationId),
          "multiBranch",
        );
      }
    }

    const updateData: Prisma.UserUpdateInput = {
      ...(dto.fullName !== undefined && { name: dto.fullName }),
      ...(dto.phone !== undefined && { phone: dto.phone }),
      ...(dto.email !== undefined && { email: dto.email }),
      ...(dto.city !== undefined && { city: dto.city }),
      ...(dto.address !== undefined && { address: dto.address ?? null }),
      ...(dto.joinDate !== undefined && { joinDate: dto.joinDate }),
      ...(dto.dob !== undefined && { dob: dto.dob ?? null }),
      ...(dto.departmentId !== undefined && {
        department: dto.departmentId
          ? { connect: { id: dto.departmentId } }
          : { disconnect: true },
      }),
      ...(branchAccess && {
        branch: branchAccess.primaryBranchId
          ? { connect: { id: branchAccess.primaryBranchId } }
          : { disconnect: true },
      }),
      ...(nextRole && {
        orgRole: { connect: { id: nextRole.id } },
        role: nextRole.baseRole,
        tokenVersion: { increment: 1 },
        ...(nextRole.baseRole === Role.ORG_ADMIN
          ? { superAdminLevel: "LEVEL_1" as const, isSystemAdmin: false }
          : {}),
      }),
    };

    if (dto.password) {
      updateData.passwordHash = await BcryptService.hashPassword(dto.password);
      updateData.tokenVersion = { increment: 1 };
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (nextRole) {
        const current = await tx.user.findUnique({
          where: { id },
          select: { role: true },
        });
        if (!current) throw new AppError("User not found", 404);
        if (current.role !== nextRole.baseRole) {
          const organizationId = requireOrganizationId(actor.organizationId);
          if (nextRole.baseRole === Role.ORG_ADMIN) {
            await assertCanAddOrgAdmin(organizationId, tx);
          } else {
            await assertCanAddAgent(organizationId, 1, tx);
          }
        }
      }
      const row = await tx.user.update({
        where: { id },
        data: updateData,
      });
      if (branchAccess) {
        await syncBranchMemberships(
          tx,
          id,
          branchAccess.branchIds,
          branchAccess.primaryBranchId,
        );
      }
      return row;
    });

    void AuditService.log({
      action: AuditAction.USER_UPDATED,
      entityType: "User",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: { fields: Object.keys(dto) },
      ipAddress: ip,
    }).catch(console.error);

    return userRepository.findById(updated.id);
  }

  async updateProfile(
    id: string,
    dto: UpdateUserProfileDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    if (actor.id !== id) {
      throw new AppError("You can only update your own profile", 403);
    }

    const user = await this.getById(id, actor);

    if (dto.email || dto.phone) {
      const conflict = await userRepository.findByEmailOrPhone(
        dto.email ?? user.email,
        dto.phone ?? user.phone,
        requireOrganizationId(actor.organizationId),
        id,
      );
      if (conflict) throw new AppError("Email or phone already in use", 409);
    }

    const updateData: Prisma.UserUpdateInput = {
      ...(dto.fullName !== undefined && { name: dto.fullName }),
      ...(dto.phone !== undefined && { phone: dto.phone }),
      ...(dto.email !== undefined && { email: dto.email }),
      ...(dto.city !== undefined && { city: dto.city }),
      ...(dto.address !== undefined && { address: dto.address ?? null }),
      ...(dto.dob !== undefined && { dob: dto.dob ?? null }),
      ...(dto.joinDate !== undefined && { joinDate: dto.joinDate }),
    };

    const updated = await userRepository.update(id, updateData);

    void AuditService.log({
      action: AuditAction.USER_UPDATED,
      entityType: "User",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: { fields: Object.keys(dto), selfUpdate: actor.id === id },
      ipAddress: ip,
    }).catch(console.error);

    return updated;
  }

  async delete(id: string, actor: JWTPayload, ip?: string) {
    await this.getById(id, actor);

    const activeTickets = await userRepository.countActiveTickets(id);
    if (activeTickets > 0) {
      throw new AppError(
        `Cannot delete user — ${activeTickets} active ticket(s) still assigned`,
        409,
      );
    }

    await userRepository.hardDelete(id);

    void AuditService.log({
      action: AuditAction.USER_DELETED,
      entityType: "User",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      ipAddress: ip,
    }).catch(console.error);
  }

  async bulkCreate(
    dto: BulkCreateUserDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const emails = dto.technicians.map((t) => t.email);
    const phones = dto.technicians.map((t) => t.phone);

    const uniqueEmails = new Set(emails);
    const uniquePhones = new Set(phones);
    if (uniqueEmails.size !== emails.length) {
      throw new AppError(
        "Duplicate emails found within the upload payload",
        422,
      );
    }
    if (uniquePhones.size !== phones.length) {
      throw new AppError(
        "Duplicate phones found within the upload payload",
        422,
      );
    }

    const conflicts = await userRepository.findAllByEmailsOrPhones(
      emails,
      phones,
      organizationId,
    );
    if (conflicts.length > 0) {
      const conflictingEmails = conflicts
        .filter((c) => emails.includes(c.email))
        .map((c) => c.email);
      const conflictingPhones = conflicts
        .filter((c) => phones.includes(c.phone))
        .map((c) => c.phone);
      throw new AppError(
        `Conflicts with existing records — emails: [${conflictingEmails.join(", ")}], phones: [${conflictingPhones.join(", ")}]`,
        409,
      );
    }

    const agentRoleId = await getDefaultOrgRoleId(organizationId, "agent");

    const defaultBranch = await ensureDefaultBranch(organizationId, {
      branchIds: [],
      primaryBranchId: null,
    });
    const result = await prisma.$transaction(async (tx) => {
      await assertCanAddAgent(organizationId, dto.technicians.length, tx);
      const counter = await tx.idCounter.upsert({
        where: {
          organizationId_prefix: { organizationId, prefix: "EMP" },
        },
        update: { lastValue: { increment: dto.technicians.length } },
        create: {
          organizationId,
          prefix: "EMP",
          lastValue: dto.technicians.length,
        },
        select: { lastValue: true },
      });

      const lastValue = counter.lastValue;
      const firstValue = lastValue - dto.technicians.length + 1;

      const records = await Promise.all(
        dto.technicians.map(async (t, i) => {
          const plain =
            t.password?.trim() || crypto.randomBytes(32).toString("hex");
          const passwordHash = await BcryptService.hashPassword(plain);
          const employeeId = `EMP-${String(firstValue + i).padStart(4, "0")}`;
          return {
            employeeId,
            name: t.fullName,
            phone: t.phone,
            email: t.email,
            city: t.city,
            address: t.address,
            passwordHash,
            joinDate: t.joinDate ?? new Date(),
            dob: t.dob,
            organizationId,
            orgRoleId: agentRoleId ?? undefined,
            branchId: defaultBranch.primaryBranchId,
          };
        }),
      );
      const created = await tx.user.createManyAndReturn({
        data: records,
        select: { id: true },
      });
      await tx.branchMembership.createMany({
        data: created.map(({ id }) => ({
          userId: id,
          branchId: defaultBranch.primaryBranchId!,
          isPrimary: true,
        })),
      });
      return { count: created.length };
    });

    void AuditService.log({
      action: AuditAction.USER_CREATED,
      entityType: "User",
      entityId: "BULK",
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: { count: result.count },
      ipAddress: ip,
    }).catch(console.error);

    return result;
  }

  async bulkSendCredentials(
    dto: BulkSendCredentialsDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const users = await Promise.all(
      dto.entries.map(async ({ technicianId, password }) => {
        const user = await userRepository.findById(technicianId);
        if (!user) throw new AppError(`User ${technicianId} not found`, 404);
        assertOrgOwnership(user.organizationId, actor);
        return { user, password };
      }),
    );

    const organizationId = requireOrganizationId(actor.organizationId);
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { slug: true },
    });
    const loginUrl = appPublicUrl(
      org?.slug ? `/auth/org/${encodeURIComponent(org.slug)}` : "/auth/org",
    );

    const results = await Promise.allSettled(
      users.map(({ user, password }) =>
        MailService.sendUserCredentials(user.email, {
          technicianName: user.fullName,
          email: user.email,
          password,
          loginUrl,
        }),
      ),
    );

    const failed: string[] = [];
    results.forEach((r, i) => {
      if (r.status === "rejected") {
        failed.push(users[i].user.email);
        console.error(
          `Failed to send credentials to ${users[i].user.email}:`,
          r.reason,
        );
      }
    });

    void AuditService.log({
      action: AuditAction.USER_UPDATED,
      entityType: "User",
      entityId: "BULK_EMAIL",
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: {
        sent: users.length - failed.length,
        failed,
      },
      ipAddress: ip,
    }).catch(console.error);

    return {
      sent: users.length - failed.length,
      failed,
    };
  }

  async exportAllUsers(
    actor: JWTPayload,
    filters?: Partial<
      Omit<OrgUserFilters, "page" | "limit" | "organizationId">
    >,
  ): Promise<IOrgUser[]> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const { search, city, isActive } = filters ?? {};
    return userRepository
      .findAll({
        page: 1,
        limit: 999999,
        organizationId,
        ...(search !== undefined && { search }),
        ...(city !== undefined && { city }),
        ...(isActive !== undefined && { isActive }),
      })
      .then((result) => result.data);
  }
}

export default new UserService();
