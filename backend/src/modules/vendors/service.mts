import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import AuditService from "@/utils/audit.service.mts";

export const createVendorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  contactPerson: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  additionalEmails: z.array(z.string().trim().email().toLowerCase()).optional().default([]),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  serviceCategories: z.array(z.string().trim().min(1).max(80)).optional().default([]),
  remarks: z.string().trim().max(1000).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const updateVendorSchema = createVendorSchema.partial();

export class VendorService {
  async list(actor: JWTPayload, query: { isActive?: string; search?: string }) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const where: Record<string, unknown> = { organizationId };

    if (query.isActive === "true") where.isActive = true;
    else if (query.isActive === "false") where.isActive = false;


    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { contactPerson: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }

    return prisma.vendor.findMany({
      where,
      include: {
        contacts: { where: { isActive: true }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
  }

  async getById(actor: JWTPayload, id: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const vendor = await prisma.vendor.findFirst({
      where: { id, organizationId },
      include: {
        contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      },
    });
    if (!vendor) throw new AppError("Vendor not found", 404);
    return vendor;
  }

  async create(actor: JWTPayload, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = createVendorSchema.parse(raw);

    const existing = await prisma.vendor.findUnique({
      where: { organizationId_code: { organizationId, code: data.code } },
      select: { id: true },
    });
    if (existing) throw new AppError(`Vendor code "${data.code}" already exists`, 409);

    const dedupedAdditional = [...new Set(data.additionalEmails.filter((e) => e !== data.email))];

    const vendor = await prisma.vendor.create({
      data: {
        organizationId,
        name: data.name,
        code: data.code,
        contactPerson: data.contactPerson,
        email: data.email,
        additionalEmails: dedupedAdditional,
        phone: data.phone ?? null,
        address: data.address ?? null,
        serviceCategories: data.serviceCategories,
        remarks: data.remarks ?? null,
        isActive: data.isActive,
        createdByUserId: actor.id,
        contacts: {
          create: [
            { name: data.contactPerson, email: data.email, phone: data.phone ?? null, isPrimary: true },
            ...dedupedAdditional.map((email) => ({ name: email.split("@")[0] || email, email, isPrimary: false })),
          ],
        },
      },
      include: { contacts: true },
    });

    await AuditService.log({
      action: "USER_CREATED",
      entityType: "Vendor",
      entityId: vendor.id,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      detail: { name: vendor.name, code: vendor.code },
      ipAddress,
    });

    return vendor;
  }

  async update(actor: JWTPayload, id: string, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.vendor.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppError("Vendor not found", 404);

    const data = updateVendorSchema.parse(raw);
    if (data.code && data.code !== existing.code) {
      const dup = await prisma.vendor.findUnique({
        where: { organizationId_code: { organizationId, code: data.code } },
        select: { id: true },
      });
      if (dup) throw new AppError(`Vendor code "${data.code}" already exists`, 409);
    }

    const primaryEmail = data.email ?? existing.email;
    const additionalEmails = data.additionalEmails !== undefined
      ? [...new Set(data.additionalEmails.filter((e) => e !== primaryEmail))]
      : existing.additionalEmails;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.vendor.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.code !== undefined ? { code: data.code } : {}),
          ...(data.contactPerson !== undefined ? { contactPerson: data.contactPerson } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          additionalEmails,
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.serviceCategories !== undefined ? { serviceCategories: data.serviceCategories } : {}),
          ...(data.remarks !== undefined ? { remarks: data.remarks } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });

      // Keep authorized contacts in sync so removed addresses cannot remain eligible.
      await tx.vendorContact.updateMany({
        where: { vendorId: id, isActive: true },
        data: { isActive: false, isPrimary: false },
      });
      const currentContacts = [
        { name: data.contactPerson ?? existing.contactPerson, email: primaryEmail, phone: data.phone ?? existing.phone, isPrimary: true },
        ...additionalEmails.map((email) => ({
          name: email.split("@")[0] || email,
          email,
          phone: null,
          isPrimary: false,
        })),
      ];
      for (const contact of currentContacts) {
        await tx.vendorContact.upsert({
          where: { vendorId_email: { vendorId: id, email: contact.email } },
          create: { vendorId: id, ...contact, isActive: true },
          update: { ...contact, isActive: true },
        });
      }

      return tx.vendor.findUniqueOrThrow({
        where: { id },
        include: { contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] } },
      });
    });

    await AuditService.log({
      action: "USER_UPDATED",
      entityType: "Vendor",
      entityId: id,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      detail: { name: updated.name, code: updated.code, isActive: updated.isActive },
      ipAddress,
    });

    return updated;
  }

  async deactivate(actor: JWTPayload, id: string, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.vendor.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppError("Vendor not found", 404);

    const updated = await prisma.vendor.update({
      where: { id },
      data: { isActive: false },
    });

    await AuditService.log({
      action: "USER_UPDATED",
      entityType: "Vendor",
      entityId: id,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      detail: { name: existing.name, code: existing.code },
      ipAddress,
    });

    return updated;
  }
}

export const vendorService = new VendorService();
