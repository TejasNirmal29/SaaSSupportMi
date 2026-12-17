import { prisma } from "@/lib/prisma.mts";
import type { Role } from "@prisma/client.ts";
import type { IAuthUserWithPassword } from "./interface.mts";

const authUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  superAdminLevel: true,
  dob: true,
  isActive: true,
  isSystemAdmin: true,
  tokenVersion: true,
  mustSetPassword: true,
  passwordHash: true,
  organizationId: true,
  employeeId: true,
  city: true,
  address: true,
  joinDate: true,
  orgRole: {
    select: {
      id: true,
      name: true,
      slug: true,
      permissions: true,
      ticketVisibility: true,
      portalAccess: true,
      baseRole: true,
    },
  },
  organization:{
    select:{
      name: true
    }
  },
  createdAt: true,
  updatedAt: true,
};

class AuthRepository {
  async findUserByIdentity(
    identity: string,
    organizationId?: string | null,
  ): Promise<IAuthUserWithPassword | null> {
    const isEmail = identity.includes("@");
    return prisma.user.findFirst({
      where: {
        ...(isEmail ? { email: identity } : { phone: identity }),
        // Explicit null means platform user (no org). Undefined = no org filter.
        ...(organizationId !== undefined ? { organizationId } : {}),
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  async findPlatformAdminByEmail(
    email: string,
  ): Promise<IAuthUserWithPassword | null> {
    // Prefer organizationId null (canonical), but still find drifted platform SAs
    const canonical = await prisma.user.findFirst({
      where: {
        email,
        role: "PLATFORM_SUPER_ADMIN",
        organizationId: null,
        isActive: true,
      },
      select: authUserSelect,
    });
    if (canonical) return canonical as IAuthUserWithPassword;

    return prisma.user.findFirst({
      where: {
        email,
        role: "PLATFORM_SUPER_ADMIN",
        isActive: true,
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  /** Org-role self-heal can corrupt platform operators to ORG_ADMIN without an org. */
  async findDriftedPlatformOperatorByEmail(
    email: string,
  ): Promise<IAuthUserWithPassword | null> {
    return prisma.user.findFirst({
      where: {
        email,
        organizationId: null,
        role: "ORG_ADMIN",
        isActive: true,
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  async repairDriftedPlatformOperator(
    userId: string,
  ): Promise<IAuthUserWithPassword> {
    return prisma.user.update({
      where: { id: userId },
      data: {
        role: "PLATFORM_SUPER_ADMIN",
        organizationId: null,
        orgRoleId: null,
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword>;
  }

  async findOrganizationIdBySlug(slug: string): Promise<string | null> {
    const org = await prisma.organization.findUnique({
      where: { slug: slug.toLowerCase() },
      select: { id: true, status: true },
    });
    if (!org || org.status === "SUSPENDED") return null;
    return org.id;
  }

  async findUserById(id: string): Promise<IAuthUserWithPassword | null> {
    return prisma.user.findUnique({
      where: { id },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  async getUserTokenVersion(userId: string): Promise<number> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { tokenVersion: true } });
    return user.tokenVersion;
  }

  async incrementUserTokenVersion(userId: string): Promise<number> {
    const { tokenVersion } = await prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
      select: { tokenVersion: true },
    });
    return tokenVersion;
  }

  async updateUserPasswordAndRotateToken(
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
  }

  async consumePasswordSetupToken(
    userId: string,
    tokenVersion: number,
    passwordHash: string,
    recovery?: { email: string; version: number },
  ): Promise<boolean> {
    return prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({
        where: { id: userId, tokenVersion, isActive: true, ...(recovery ? {
          recoveryEmail: recovery.email, recoveryEmailVersion: recovery.version,
          recoveryEmailVerifiedAt: { not: null }, role: { in: ["ORG_ADMIN", "EMPLOYEE"] },
          organization: { status: { not: "SUSPENDED" } },
        } : {}) },
        data: { passwordHash, mustSetPassword: false, tokenVersion: { increment: 1 } },
      });
      if (!updated.count) return false;
      await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return true;
    });
  }

  async findTechnicianByEmail(
    email: string,
    organizationId?: string,
  ): Promise<IAuthUserWithPassword | null> {
    return prisma.user.findFirst({
      where: {
        email,
        role: "EMPLOYEE" as Role,
        isActive: true,
        ...(organizationId ? { organizationId } : {}),
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  async findUserByEmailInOrg(
    email: string,
    organizationId: string,
  ): Promise<IAuthUserWithPassword | null> {
    return prisma.user.findFirst({
      where: {
        email,
        organizationId,
        isActive: true,
        role: { in: ["ORG_ADMIN", "EMPLOYEE"] },
      },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  async findOrganizationBySlug(slug: string) {
    return prisma.organization.findUnique({
      where: { slug: slug.toLowerCase() },
      select: { id: true, name: true, slug: true, status: true },
    });
  }

  async findTechnicianById(
    id: string,
  ): Promise<IAuthUserWithPassword | null> {
    return prisma.user.findFirst({
      where: { id, role: "EMPLOYEE" as Role },
      select: authUserSelect,
    }) as Promise<IAuthUserWithPassword | null>;
  }

  /** @deprecated use incrementUserTokenVersion — agents are User rows */
  async incrementTechnicianTokenVersion(id: string): Promise<number> {
    return this.incrementUserTokenVersion(id);
  }

  /** @deprecated use updateUserPasswordAndRotateToken — agents are User rows */
  async updateTechnicianPasswordAndRotateToken(
    id: string,
    passwordHash: string,
  ): Promise<void> {
    return this.updateUserPasswordAndRotateToken(id, passwordHash);
  }
}

export default new AuthRepository();
