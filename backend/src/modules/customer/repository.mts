// src/modules/customer/repository.mts
import { prisma } from "@/lib/prisma.mts";
import { Prisma } from "@prisma/client.ts";
import { excludeDeleted, softDeleteData, restoreData } from "@/lib/soft-delete.mts";
import type {
  ICustomerRepository,
  ICustomer,
  CustomerOption,
  CreateCustomerData,
  UpdateCustomerData,
  CustomerFilters,
  PaginatedCustomers,
  ICustomerSearchResult,
} from "./interface.mts";

// ─── Shared select ────────────────────────────────────────────────────────────
const customerSelect = {
  id: true,
  customerId: true,
  organizationId: true,
  companyName: true,
  pocName: true,
  pocPhone: true,
  pocEmail: true,
  city: true,
  address: true,
  gmapLink: true,
  isActive: true,
  portalEnabled: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  deletedByUserId: true,
  deleteReason: true,
  restoredAt: true,
  restoredByUserId: true,
  _count: { select: { tickets: true } },
} satisfies Prisma.CustomerSelect;

type CustomerRow = Prisma.CustomerGetPayload<{ select: typeof customerSelect }>;

function mapCustomer(raw: CustomerRow): ICustomer {
  const { _count, ...rest } = raw;
  return { ...rest, totalTickets: _count.tickets };
}

// ─── Where builder ────────────────────────────────────────────────────────────
function buildWhere(filters: CustomerFilters): Prisma.CustomerWhereInput {
  return {
    organizationId: filters.organizationId,
    ...excludeDeleted(),
    ...(filters.isActive !== undefined && { isActive: filters.isActive }),
    ...(filters.city && {
      city: { contains: filters.city, mode: "insensitive" },
    }),
    ...(filters.pocPhone && { pocPhone: { contains: filters.pocPhone } }),
    ...(filters.pocEmail && {
      pocEmail: { contains: filters.pocEmail, mode: "insensitive" },
    }),
    ...(filters.search && {
      OR: [
        { companyName: { contains: filters.search, mode: "insensitive" } },
        { pocName: { contains: filters.search, mode: "insensitive" } },
        { city: { contains: filters.search, mode: "insensitive" } },
        { pocEmail: { contains: filters.search, mode: "insensitive" } },
        { pocPhone: { contains: filters.search } },
      ],
    }),
  };
}

// ─── Repository ───────────────────────────────────────────────────────────────
class CustomerRepository implements ICustomerRepository {
  // ─── Search ───────────────────────────────────────────────────────────────
  async searchCustomers(
    q: string,
    limit: number,
    organizationId: string,
  ): Promise<ICustomerSearchResult[]> {
    const initials = q.replace(/\s+/g, "").toLowerCase();
    const isInitials =
      /^[a-z]{1,6}$/i.test(initials) &&
      q.split(/\s+/).every((w) => w.length <= 2);

    const rows = await prisma.customer.findMany({
      where: {
        isActive: true,
        organizationId,
        ...excludeDeleted(),
        OR: [
          { companyName: { contains: q, mode: "insensitive" } },
          { pocName: { contains: q, mode: "insensitive" } },
          { pocPhone: { contains: q } },
          { pocEmail: { contains: q, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        customerId: true,
        companyName: true,
        pocName: true,
        pocPhone: true,
        pocEmail: true,
        city: true,
      },
      orderBy: { companyName: "asc" },
      take: isInitials ? limit * 4 : limit,
    });

    if (!isInitials) return rows;

    const out: ICustomerSearchResult[] = [];
    for (const c of rows) {
      const ci = c.companyName
        .split(/\s+/)
        .map((w) => w[0]?.toLowerCase() ?? "")
        .join("");
      if (ci.startsWith(initials)) {
        out.push(c);
        if (out.length === limit) break;
      }
    }
    return out;
  }

  // Lightweight search for technicians: only return id + companyName
  async searchCustomersLite(
    q: string,
    limit: number,
    organizationId: string,
  ): Promise<{ id: string; companyName: string }[]> {
    const rows = await prisma.customer.findMany({
      where: {
        isActive: true,
        organizationId,
        ...excludeDeleted(),
        OR: [
          { companyName: { contains: q, mode: "insensitive" } },
          { pocName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, companyName: true },
      orderBy: { companyName: "asc" },
      take: limit,
    });
    return rows;
  }

  // ─── List ─────────────────────────────────────────────────────────────────
  async findAll(filters: CustomerFilters): Promise<PaginatedCustomers> {
    const page = Math.max(filters.page, 1);
    const limit = Math.max(filters.limit, 1);
    const skip = (page - 1) * limit;
    const where = buildWhere(filters);

    const [data, total] = await prisma.$transaction([
      prisma.customer.findMany({
        where,
        select: customerSelect,
        orderBy: { companyName: "asc" },
        skip,
        take: limit,
      }),
      prisma.customer.count({ where }),
    ]);

    return {
      data: data.map(mapCustomer),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOptions(organizationId: string): Promise<CustomerOption[]> {
    return prisma.customer.findMany({
      where: { isActive: true, organizationId, ...excludeDeleted() },
      select: {
        id: true,
        customerId: true,
        companyName: true,
        pocName: true,
        pocPhone: true,
        city: true,
      },
      orderBy: { companyName: "asc" },
    });
  }

  async findById(id: string): Promise<ICustomer | null> {
    const raw = await prisma.customer.findFirst({
      where: { id, ...excludeDeleted() },
      select: customerSelect,
    });
    return raw ? mapCustomer(raw) : null;
  }

  async findByIdIncludingDeleted(id: string): Promise<ICustomer | null> {
    const raw = await prisma.customer.findUnique({
      where: { id },
      select: customerSelect,
    });
    return raw ? mapCustomer(raw) : null;
  }

  // ─── Write ────────────────────────────────────────────────────────────────
  async create(
    data: CreateCustomerData,
    tx?: Prisma.TransactionClient,
  ): Promise<ICustomer> {
    const db = tx ?? prisma;
    const raw = await db.customer.create({
      data: {
        customerId: data.customerId,
        companyName: data.companyName,
        pocName: data.pocName,
        pocPhone: data.pocPhone,
        pocEmail: data.pocEmail,
        city: data.city,
        address: data.address,
        gmapLink: data.gmapLink,
        isActive: true,
        portalEnabled: data.portalEnabled === true,
        organization: { connect: { id: data.organizationId } },
      },
      select: customerSelect,
    });
    return mapCustomer(raw);
  }

  async update(id: string, data: UpdateCustomerData): Promise<ICustomer> {
    const raw = await prisma.customer.update({
      where: { id },
      data: {
        ...data,
        // Ensure customer remains active when not explicitly changed
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
      select: customerSelect,
    });
    return mapCustomer(raw);
  }

  async softDelete(id: string, userId: string, reason?: string): Promise<void> {
    await prisma.customer.update({
      where: { id },
      data: softDeleteData(userId, reason),
    });
  }

  async restore(id: string, userId: string): Promise<ICustomer> {
    const raw = await prisma.customer.update({
      where: { id },
      data: restoreData(userId),
      select: customerSelect,
    });
    return mapCustomer(raw);
  }
}

export default new CustomerRepository();
