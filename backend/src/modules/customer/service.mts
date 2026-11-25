// src/modules/customer/service.mts
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import customerRepository from "./repository.mts";

import type {
  ICustomer,
  PaginatedCustomers,
  CustomerOption,
  ICustomerSearchResult,
  CustomerFilters,
} from "./interface.mts";
import type {
  CreateCustomerInputType,
  QuickCreateCustomerDtoType,
  UpdateCustomerDtoType,
  CustomerListQueryDtoType,
} from "./dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { AuditAction, ActorType } from "@prisma/client.ts";
import type { Prisma } from "@prisma/client.ts";
import {
  assertCanAddContact,
  requireOrganizationId,
} from "@/lib/planLimits.mts";
import { assertOrgOwnership } from "@/lib/orgGuard.mts";

class CustomerService {
  // ─── Search ───────────────────────────────────────────────────────────────
  async searchCustomers(
    q: string,
    limit: number,
    actor: JWTPayload,
  ): Promise<ICustomerSearchResult[]> {
    return customerRepository.searchCustomers(
      q,
      limit,
      requireOrganizationId(actor.organizationId),
    );
  }

  // Lightweight search for technicians: only id + companyName
  async searchCustomersLite(
    q: string,
    limit: number,
    actor: JWTPayload,
  ): Promise<{ id: string; companyName: string }[]> {
    return customerRepository.searchCustomersLite(
      q,
      limit,
      requireOrganizationId(actor.organizationId),
    );
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────
  private async ensureExists(
    id: string,
    actor: JWTPayload,
  ): Promise<ICustomer> {
    const customer = await customerRepository.findById(id);
    if (!customer) throw new AppError("Customer not found", 404);
    assertOrgOwnership(customer.organizationId, actor);
    return customer;
  }

  private async generateCustomerId(
    organizationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const counter = await tx.idCounter.upsert({
      where: {
        organizationId_prefix: { organizationId, prefix: "CUS" },
      },
      update: { lastValue: { increment: 1 } },
      create: { organizationId, prefix: "CUS", lastValue: 1 },
    });
    return `CUS-${String(counter.lastValue).padStart(4, "0")}`;
  }

  /** Shared customer creation logic for the manual and bulk paths. */
  async createCustomerInTransaction(
    dto: CreateCustomerInputType,
    organizationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<ICustomer> {
    await assertCanAddContact(organizationId, tx);
    const customerId = await this.generateCustomerId(organizationId, tx);
    return customerRepository.create(
      {
        customerId,
        organizationId,
        companyName: dto.companyName,
        pocName: dto.pocName,
        pocPhone: dto.pocPhone,
        pocEmail: dto.pocEmail,
        city: dto.city,
        address: dto.address,
        gmapLink: dto.gmapLink,
        portalEnabled: dto.portalEnabled,
      },
      tx,
    );
  }

  // ─── List ─────────────────────────────────────────────────────────────────
  async getAllCustomers(
    query: CustomerListQueryDtoType,
    actor: JWTPayload,
  ): Promise<PaginatedCustomers> {
    return customerRepository.findAll({
      page: query.page,
      limit: query.limit,
      organizationId: requireOrganizationId(actor.organizationId),
      search: query.search,
      city: query.city,
      isActive: query.isActive,
      pocPhone: query.pocPhone,
      pocEmail: query.pocEmail,
    });
  }

  async getCustomerOptions(actor: JWTPayload): Promise<CustomerOption[]> {
    return customerRepository.findOptions(
      requireOrganizationId(actor.organizationId),
    );
  }

  async getCustomerById(id: string, actor: JWTPayload): Promise<ICustomer> {
    return this.ensureExists(id, actor);
  }

  // ─── Create ──────────────────────────────────────────────────────────────
  async createCustomer(
    dto: CreateCustomerInputType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ICustomer> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const customer = await prisma.$transaction((tx) =>
      this.createCustomerInTransaction(dto, organizationId, tx),
    );

    void AuditService.log({
      action: AuditAction.CUSTOMER_CREATED,
      entityType: "Customer",
      entityId: customer.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: {
        companyName: customer.companyName,
        customerId: customer.customerId,
      },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] CUSTOMER_CREATED failed:", err));

    return customer;
  }

  // Minimal-field create used from the ticket creation flow (channel=EXTERNAL)
  async quickCreateCustomer(
    dto: QuickCreateCustomerDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ICustomer> {
    return this.createCustomer(
      {
        ...dto,
        city: dto.city?.trim() || "—",
        portalEnabled: false,
      },
      actor,
      ip,
    );
  }

  // ─── Update ──────────────────────────────────────────────────────────────
  async updateCustomer(
    id: string,
    dto: UpdateCustomerDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ICustomer> {
    await this.ensureExists(id, actor);

    const updated = await customerRepository.update(id, {
      companyName: dto.companyName,
      pocName: dto.pocName,
      pocPhone: dto.pocPhone,
      pocEmail: dto.pocEmail,
      city: dto.city,
      address: dto.address,
      gmapLink: dto.gmapLink,
      isActive: dto.isActive,
      portalEnabled: dto.portalEnabled,
    });

    void AuditService.log({
      action: AuditAction.CUSTOMER_UPDATED,
      entityType: "Customer",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: { changes: dto },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] CUSTOMER_UPDATED failed:", err));

    return updated;
  }

  // ─── Soft delete ──────────────────────────────────────────────────────────
  async deleteCustomer(
    id: string,
    actor: JWTPayload,
    ip?: string,
    reason?: string,
  ): Promise<void> {
    const existing = await this.ensureExists(id, actor);

    const openTickets = await prisma.ticket.count({
      where: { customerId: id, status: { not: "CLOSED" }, deletedAt: null },
    });
    if (openTickets > 0) {
      throw new AppError(
        `Cannot delete customer — ${openTickets} open ticket(s) linked`,
        400,
      );
    }

    await customerRepository.softDelete(id, actor.id, reason);

    void AuditService.log({
      action: AuditAction.CUSTOMER_DELETED,
      entityType: "Customer",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: { companyName: existing.companyName, reason: reason ?? null, soft: true },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] CUSTOMER_DELETED failed:", err));
  }

  // ─── Restore ──────────────────────────────────────────────────────────────
  async restoreCustomer(
    id: string,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ICustomer> {
    const existing = await customerRepository.findByIdIncludingDeleted(id);
    if (!existing) throw new AppError("Customer not found", 404);
    assertOrgOwnership(existing.organizationId, actor);
    if (!existing.deletedAt) {
      throw new AppError("Customer is not deleted", 422);
    }

    const restored = await customerRepository.restore(id, actor.id);

    void AuditService.log({
      action: AuditAction.CUSTOMER_UPDATED,
      entityType: "Customer",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      detail: { restored: true, companyName: restored.companyName },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] restoreCustomer failed:", err));

    return restored;
  }

  // ─── Export all customers ────────────────────────────────────────────────────
  async exportAllCustomers(
    actor: JWTPayload,
    filters?: Partial<Omit<CustomerFilters, "page" | "limit" | "organizationId">>,
  ): Promise<ICustomer[]> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const { search, city, isActive, pocPhone, pocEmail } = filters ?? {};
    return customerRepository
      .findAll({
        page: 1,
        limit: 999999,
        organizationId,
        ...(search !== undefined && { search }),
        ...(city !== undefined && { city }),
        ...(isActive !== undefined && { isActive }),
        ...(pocPhone !== undefined && { pocPhone }),
        ...(pocEmail !== undefined && { pocEmail }),
      })
      .then((result) => result.data);
  }
}

export default new CustomerService();
