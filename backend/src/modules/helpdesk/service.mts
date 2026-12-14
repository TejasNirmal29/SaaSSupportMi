import { Prisma } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { requireOrganizationId, hasFeature } from "@/lib/planLimits.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import {
  parseTicketOrgSettings,
  parseExternalVendorSettings,
  parseTicketRules,
  resolveTicketSettingsWithDefaults,
  type TicketOrgSettings,
} from "@/lib/ticket-settings.mts";
import { excludeDeleted } from "@/lib/soft-delete.mts";
import type {
  UpdateTicketSettingsDtoType,
  CreateSavedViewDtoType,
  UpdateSavedViewDtoType,
  CreateCannedResponseDtoType,
  UpdateCannedResponseDtoType,
} from "./dto.mts";

export type HelpdeskStats = {
  open: number;
  unassigned: number;
  breachedSla: number;
  avgFirstResponseHours: number | null;
  avgResolutionHours: number | null;
  slaComplianceRate: number | null;
};

class HelpdeskService {
  // ─── Stats ───────────────────────────────────────────────────────────────────
  async getStats(actor: JWTPayload): Promise<HelpdeskStats> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const now = new Date();
    const notDeleted = excludeDeleted();

    const openWhere = {
      organizationId,
      ...notDeleted,
      status: { notIn: ["CLOSED" as const] },
    };

    const [open, unassigned, breachedSla, frRows, resRows, complianceRows] =
      await Promise.all([
        prisma.ticket.count({ where: openWhere }),
        prisma.ticket.count({
          where: {
            ...openWhere,
            assigneeId: null,
            ticketAssignments: { none: {} },
          },
        }),
        prisma.ticket.count({
          where: {
            ...openWhere,
            slaDueAt: { lt: now },
          },
        }),
        prisma.$queryRaw<[{ avg_hours: number | null }]>`
          SELECT AVG(EXTRACT(EPOCH FROM ("firstRespondedAt" - "createdAt")) / 3600.0) AS avg_hours
          FROM tickets
          WHERE "organizationId" = ${organizationId}
            AND "deletedAt" IS NULL
            AND "firstRespondedAt" IS NOT NULL
        `,
        prisma.$queryRaw<[{ avg_hours: number | null }]>`
          SELECT AVG(EXTRACT(EPOCH FROM ("closedAt" - "createdAt")) / 3600.0) AS avg_hours
          FROM tickets
          WHERE "organizationId" = ${organizationId}
            AND "deletedAt" IS NULL
            AND "closedAt" IS NOT NULL
        `,
        prisma.$queryRaw<[{ met: bigint; total: bigint }]>`
          SELECT
            COUNT(*) FILTER (WHERE "closedAt" IS NOT NULL AND "closedAt" <= "slaDueAt") AS met,
            COUNT(*) AS total
          FROM tickets
          WHERE "organizationId" = ${organizationId}
            AND "deletedAt" IS NULL
            AND "slaDueAt" IS NOT NULL
            AND status = 'CLOSED'
        `,
      ]);

    const avgFirst =
      frRows[0]?.avg_hours != null
        ? Math.round(Number(frRows[0].avg_hours) * 100) / 100
        : null;
    const avgRes =
      resRows[0]?.avg_hours != null
        ? Math.round(Number(resRows[0].avg_hours) * 100) / 100
        : null;

    const totalSla = Number(complianceRows[0]?.total ?? 0);
    const metSla = Number(complianceRows[0]?.met ?? 0);
    const slaComplianceRate =
      totalSla > 0
        ? Math.round((metSla / totalSla) * 10_000) / 100
        : null;

    return {
      open,
      unassigned,
      breachedSla,
      avgFirstResponseHours: avgFirst,
      avgResolutionHours: avgRes,
      slaComplianceRate,
    };
  }

  // ─── Settings ────────────────────────────────────────────────────────────────
  async getTicketSettings(actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { settings: true },
    });
    if (!org) throw new AppError("Organization not found", 404);
    return resolveTicketSettingsWithDefaults(
      parseTicketOrgSettings(org.settings),
    );
  }

  async updateTicketSettings(
    dto: UpdateTicketSettingsDtoType,
    actor: JWTPayload,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { settings: true },
    });
    if (!org) throw new AppError("Organization not found", 404);

    const root =
      org.settings && typeof org.settings === "object" && !Array.isArray(org.settings)
        ? { ...(org.settings as Record<string, unknown>) }
        : {};
    const existing = parseTicketOrgSettings(org.settings);
    const touchesSla = dto.slaHours !== undefined || dto.escalationTechHours !== undefined || dto.escalationAdminHours !== undefined;
    if (touchesSla && !(await hasFeature(organizationId, "sla"))) {
      throw new AppError("SLA settings require an SLA-enabled plan", 403);
    }
    const nextTickets: TicketOrgSettings = {
      ...existing,
      ...(dto.escalationTechHours !== undefined && {
        escalationTechHours: dto.escalationTechHours,
      }),
      ...(dto.escalationAdminHours !== undefined && {
        escalationAdminHours: dto.escalationAdminHours,
      }),
      ...(dto.slaHours !== undefined && {
        slaHours: {
          ...existing.slaHours,
          ...dto.slaHours,
        },
      }),
      ...(dto.externalVendor !== undefined && {
        externalVendor: {
          ...parseExternalVendorSettings({ tickets: existing }),
          ...dto.externalVendor,
        },
      }),
      ...(dto.ticketRules !== undefined && {
        ticketRules: {
          ...parseTicketRules({ tickets: existing }),
          ...dto.ticketRules,
        },
      }),
    };

    root.tickets = nextTickets;

    await prisma.organization.update({
      where: { id: organizationId },
      data: { settings: root as Prisma.InputJsonValue },
    });

    return resolveTicketSettingsWithDefaults(nextTickets);
  }

  // ─── Saved views ─────────────────────────────────────────────────────────────
  async listSavedViews(actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    return prisma.ticketSavedView.findMany({
      where: { organizationId, userId: actor.id },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    });
  }

  async createSavedView(dto: CreateSavedViewDtoType, actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);

    if (dto.isDefault) {
      await prisma.ticketSavedView.updateMany({
        where: { organizationId, userId: actor.id, isDefault: true },
        data: { isDefault: false },
      });
    }

    try {
      return await prisma.ticketSavedView.create({
        data: {
          organizationId,
          userId: actor.id,
          name: dto.name,
          filters: dto.filters as Prisma.InputJsonValue,
          isDefault: dto.isDefault ?? false,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new AppError("A saved view with this name already exists", 409);
      }
      throw err;
    }
  }

  async updateSavedView(
    id: string,
    dto: UpdateSavedViewDtoType,
    actor: JWTPayload,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.ticketSavedView.findFirst({
      where: { id, organizationId, userId: actor.id },
    });
    if (!existing) throw new AppError("Saved view not found", 404);

    if (dto.isDefault === true) {
      await prisma.ticketSavedView.updateMany({
        where: {
          organizationId,
          userId: actor.id,
          isDefault: true,
          NOT: { id },
        },
        data: { isDefault: false },
      });
    }

    try {
      return await prisma.ticketSavedView.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.filters !== undefined && {
            filters: dto.filters as Prisma.InputJsonValue,
          }),
          ...(dto.isDefault !== undefined && { isDefault: dto.isDefault }),
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new AppError("A saved view with this name already exists", 409);
      }
      throw err;
    }
  }

  async deleteSavedView(id: string, actor: JWTPayload): Promise<void> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.ticketSavedView.findFirst({
      where: { id, organizationId, userId: actor.id },
    });
    if (!existing) throw new AppError("Saved view not found", 404);
    await prisma.ticketSavedView.delete({ where: { id } });
  }

  // ─── Canned responses ────────────────────────────────────────────────────────
  async listCannedResponses(actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    return prisma.cannedResponse.findMany({
      where: { organizationId, isActive: true },
      orderBy: { title: "asc" },
    });
  }

  async createCannedResponse(
    dto: CreateCannedResponseDtoType,
    actor: JWTPayload,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    return prisma.cannedResponse.create({
      data: {
        organizationId,
        title: dto.title,
        body: dto.body,
        categoryId: dto.categoryId ?? null,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateCannedResponse(
    id: string,
    dto: UpdateCannedResponseDtoType,
    actor: JWTPayload,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.cannedResponse.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new AppError("Canned response not found", 404);

    return prisma.cannedResponse.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.body !== undefined && { body: dto.body }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async deleteCannedResponse(id: string, actor: JWTPayload): Promise<void> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.cannedResponse.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new AppError("Canned response not found", 404);
    await prisma.cannedResponse.delete({ where: { id } });
  }
}

export default new HelpdeskService();
