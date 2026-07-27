// src/modules/catalog/repository.mts
// ─────────────────────────────────────────────────────────────────────────────
// Single repository for: ProductCategory, IssueType, JobType, CustomerCategory
// ─────────────────────────────────────────────────────────────────────────────
import { prisma } from "@/lib/prisma.mts";
import { Prisma } from "@prisma/client.ts";
import type {
  // ProductCategory
  IProductCategory,
  IProductCategoryOption,
  CreateProductCategoryData,
  UpdateProductCategoryData,
  ProductCategoryFilters,
  PaginatedResult,
  // IssueType
  IIssueType,
  IIssueTypeOption,
  CreateIssueTypeData,
  UpdateIssueTypeData,
  IssueTypeFilters,
  // JobType
  IJobType,
  IJobTypeOption,
  CreateJobTypeData,
  UpdateJobTypeData,
  JobTypeFilters,
  // CustomerCategory
  ICustomerCategory,
  ICustomerCategoryOption,
  CreateCustomerCategoryData,
  UpdateCustomerCategoryData,
  CustomerCategoryFilters,
  // CustomerType
  ICustomerType,
  ICustomerTypeOption,
  CustomerTypeFilters,
  CreateCustomerTypeData,
  UpdateCustomerTypeData,
  // TicketCategory
  ITicketCategory,
  ITicketCategoryOption,
  CreateTicketCategoryData,
  UpdateTicketCategoryData,
  TicketCategoryFilters,
} from "./interface.mts";

// ─── Select shapes ────────────────────────────────────────────────────────────

const productCategorySelect = {
  id: true,
  name: true,
  isDefault: true,
  isOther: true,
  sortOrder: true,
  organizationId: true,
} satisfies Prisma.ProductCategorySelect;

const issueTypeSelect = {
  id: true,
  name: true,
  isDefault: true,
  isOther: true,
  sortOrder: true,
  productCategoryId: true,
  productCategory: {
    select: { id: true, name: true, organizationId: true },
  },
} satisfies Prisma.IssueTypeSelect;

const jobTypeSelect = {
  id: true,
  name: true,
  isDefault: true,
  isOther: true,
  sortOrder: true,
  organizationId: true,
} satisfies Prisma.JobTypeSelect;

const customerCategorySelect = {
  id: true,
  name: true,
  isDefault: true,
  organizationId: true,
  createdAt: true,
} satisfies Prisma.CustomerCategorySelect;

const ticketCategorySelect = {
  id: true,
  name: true,
  isDefault: true,
  sortOrder: true,
  organizationId: true,
} satisfies Prisma.TicketCategorySelect;

// ─── Helper ───────────────────────────────────────────────────────────────────

function buildMeta(total: number, page: number, limit: number) {
  return { total, page, limit, totalPages: Math.ceil(total / limit) };
}

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCT CATEGORY REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

class ProductCategoryRepository {
  async findAll(
    f: ProductCategoryFilters,
  ): Promise<PaginatedResult<IProductCategory>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.ProductCategoryWhereInput = {
      organizationId: f.organizationId,
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.productCategory.findMany({
        where,
        select: productCategorySelect,
        orderBy: { sortOrder: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.productCategory.count({ where }),
    ]);

    return {
      data: data as IProductCategory[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  async findAllOptions(organizationId: string): Promise<IProductCategoryOption[]> {
    return prisma.productCategory.findMany({
      where: { organizationId },
      select: { id: true, name: true, isOther: true },
      orderBy: { sortOrder: "asc" },
    });
  }

  async findById(id: string): Promise<IProductCategory | null> {
    return prisma.productCategory.findUnique({
      where: { id },
      select: productCategorySelect,
    }) as Promise<IProductCategory | null>;
  }

  async findByName(
    name: string,
    organizationId: string,
  ): Promise<IProductCategory | null> {
    return prisma.productCategory.findUnique({
      where: { organizationId_name: { organizationId, name } },
      select: productCategorySelect,
    }) as Promise<IProductCategory | null>;
  }

  async create(data: CreateProductCategoryData): Promise<IProductCategory> {
    return prisma.productCategory.create({
      data: {
        name: data.name,
        sortOrder: data.sortOrder,
        organizationId: data.organizationId,
        isDefault: false,
        isOther: false,
      },
      select: productCategorySelect,
    }) as Promise<IProductCategory>;
  }

  async update(
    id: string,
    data: UpdateProductCategoryData,
  ): Promise<IProductCategory> {
    return prisma.productCategory.update({
      where: { id },
      data,
      select: productCategorySelect,
    }) as Promise<IProductCategory>;
  }

  async delete(id: string): Promise<void> {
    await prisma.productCategory.delete({ where: { id } });
  }

  async countLinkedTickets(_id: string): Promise<number> {
    // Tickets no longer link directly to ProductCategory (CRMMI-style TicketCategory is used instead).
    return 0;
  }

  async countLinkedWarranties(_id: string): Promise<number> {
    // Warranty module removed from tickets-only schema
    return 0;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ISSUE TYPE REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

class IssueTypeRepository {
  async findAll(f: IssueTypeFilters): Promise<PaginatedResult<IIssueType>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.IssueTypeWhereInput = {
      productCategory: { organizationId: f.organizationId },
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
      ...(f.productCategoryId && { productCategoryId: f.productCategoryId }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.issueType.findMany({
        where,
        select: issueTypeSelect,
        orderBy: { sortOrder: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.issueType.count({ where }),
    ]);

    return {
      data: data as unknown as IIssueType[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  // Options filtered by productCategoryId — used in ticket form dropdowns
  async findOptionsByCategory(
    productCategoryId: string,
  ): Promise<IIssueTypeOption[]> {
    return prisma.issueType.findMany({
      where: { productCategoryId },
      select: { id: true, name: true, isOther: true },
      orderBy: { sortOrder: "asc" },
    });
  }
  // repository.mts — IssueTypeRepository
  async createOther(productCategoryId: string): Promise<void> {
    await prisma.issueType.create({
      data: {
        name: "Other Issue",
        productCategoryId,
        isDefault: false,
        isOther: true,
        sortOrder: 9999, // always sorts last
      },
    });
  }
  async findById(id: string): Promise<IIssueType | null> {
    return prisma.issueType.findUnique({
      where: { id },
      select: issueTypeSelect,
    }) as unknown as Promise<IIssueType | null>;
  }

  async findByNameAndCategory(
    name: string,
    productCategoryId: string,
  ): Promise<IIssueType | null> {
    return prisma.issueType.findUnique({
      where: { name_productCategoryId: { name, productCategoryId } },
      select: issueTypeSelect,
    }) as unknown as Promise<IIssueType | null>;
  }

  async create(data: CreateIssueTypeData): Promise<IIssueType> {
    return prisma.issueType.create({
      data: {
        name: data.name,
        sortOrder: data.sortOrder,
        productCategoryId: data.productCategoryId,
        isDefault: false,
        isOther: false,
      },
      select: issueTypeSelect,
    }) as unknown as Promise<IIssueType>;
  }

  async update(id: string, data: UpdateIssueTypeData): Promise<IIssueType> {
    return prisma.issueType.update({
      where: { id },
      data,
      select: issueTypeSelect,
    }) as unknown as Promise<IIssueType>;
  }

  async delete(id: string): Promise<void> {
    await prisma.issueType.delete({ where: { id } });
  }

  async countLinkedTickets(_id: string): Promise<number> {
    // Tickets no longer link directly to IssueType (CRMMI-style TicketCategory is used instead).
    return 0;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// JOB TYPE REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

class JobTypeRepository {
  async findAll(f: JobTypeFilters): Promise<PaginatedResult<IJobType>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.JobTypeWhereInput = {
      organizationId: f.organizationId,
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.jobType.findMany({
        where,
        select: jobTypeSelect,
        orderBy: { sortOrder: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.jobType.count({ where }),
    ]);

    return {
      data: data as IJobType[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  async findAllOptions(organizationId: string): Promise<IJobTypeOption[]> {
    return prisma.jobType.findMany({
      where: { organizationId },
      select: { id: true, name: true, isOther: true },
      orderBy: { sortOrder: "asc" },
    });
  }

  async findById(id: string): Promise<IJobType | null> {
    return prisma.jobType.findUnique({
      where: { id },
      select: jobTypeSelect,
    }) as Promise<IJobType | null>;
  }

  async findByName(
    name: string,
    organizationId: string,
  ): Promise<IJobType | null> {
    return prisma.jobType.findUnique({
      where: { organizationId_name: { organizationId, name } },
      select: jobTypeSelect,
    }) as Promise<IJobType | null>;
  }

  async create(data: CreateJobTypeData): Promise<IJobType> {
    return prisma.jobType.create({
      data: {
        name: data.name,
        sortOrder: data.sortOrder,
        organizationId: data.organizationId,
        isDefault: false,
      },
      select: jobTypeSelect,
    }) as Promise<IJobType>;
  }

  async update(id: string, data: UpdateJobTypeData): Promise<IJobType> {
    return prisma.jobType.update({
      where: { id },
      data,
      select: jobTypeSelect,
    }) as Promise<IJobType>;
  }

  async delete(id: string): Promise<void> {
    await prisma.jobType.delete({ where: { id } });
  }

  async countLinkedTickets(_id: string): Promise<number> {
    // Tickets no longer link directly to JobType (CRMMI-style TicketCategory is used instead).
    return 0;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER CATEGORY REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

class CustomerCategoryRepository {
  async findAll(
    f: CustomerCategoryFilters,
  ): Promise<PaginatedResult<ICustomerCategory>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.CustomerCategoryWhereInput = {
      organizationId: f.organizationId,
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.customerCategory.findMany({
        where,
        select: customerCategorySelect,
        orderBy: { name: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.customerCategory.count({ where }),
    ]);

    return {
      data: data as ICustomerCategory[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  async findAllOptions(
    organizationId: string,
  ): Promise<ICustomerCategoryOption[]> {
    return prisma.customerCategory.findMany({
      where: { organizationId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  async findById(id: string): Promise<ICustomerCategory | null> {
    return prisma.customerCategory.findUnique({
      where: { id },
      select: customerCategorySelect,
    }) as Promise<ICustomerCategory | null>;
  }

  async findByName(
    name: string,
    organizationId: string,
  ): Promise<ICustomerCategory | null> {
    return prisma.customerCategory.findUnique({
      where: { organizationId_name: { organizationId, name } },
      select: customerCategorySelect,
    }) as Promise<ICustomerCategory | null>;
  }

  async create(data: CreateCustomerCategoryData): Promise<ICustomerCategory> {
    return prisma.customerCategory.create({
      data: {
        name: data.name,
        isDefault: data.isDefault,
        organizationId: data.organizationId,
      },
      select: customerCategorySelect,
    }) as Promise<ICustomerCategory>;
  }

  async update(
    id: string,
    data: UpdateCustomerCategoryData,
  ): Promise<ICustomerCategory> {
    return prisma.customerCategory.update({
      where: { id },
      data,
      select: customerCategorySelect,
    }) as Promise<ICustomerCategory>;
  }

  async delete(id: string): Promise<void> {
    await prisma.customerCategory.delete({ where: { id } });
  }

  // Customer no longer links to CustomerCategory — always safe to delete.
  async countLinkedCustomers(_id: string): Promise<number> {
    return 0;
  }
}

const customerTypeSelect = {
  id: true,
  name: true,
  allowsProductCategory: true,
  isSystem: true,
  isActive: true,
  organizationId: true,
} satisfies Prisma.CustomerTypeSelect;

class CustomerTypeRepository {
  async findAll(
    f: CustomerTypeFilters,
  ): Promise<PaginatedResult<ICustomerType>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.CustomerTypeWhereInput = {
      organizationId: f.organizationId,
      ...(f.isActive !== undefined && { isActive: f.isActive }),
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.customerType.findMany({
        where,
        select: customerTypeSelect,
        orderBy: { name: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.customerType.count({ where }),
    ]);

    return {
      data: data as ICustomerType[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  async findAllOptions(organizationId: string): Promise<ICustomerTypeOption[]> {
    return prisma.customerType.findMany({
      where: { isActive: true, organizationId },
      select: { id: true, name: true, allowsProductCategory: true },
      orderBy: { name: "asc" },
    });
  }

  async findById(id: string): Promise<ICustomerType | null> {
    return prisma.customerType.findUnique({
      where: { id },
      select: customerTypeSelect,
    }) as Promise<ICustomerType | null>;
  }

  async findByName(
    name: string,
    organizationId: string,
  ): Promise<ICustomerType | null> {
    return prisma.customerType.findUnique({
      where: { organizationId_name: { organizationId, name } },
      select: customerTypeSelect,
    }) as Promise<ICustomerType | null>;
  }

  async create(data: CreateCustomerTypeData): Promise<ICustomerType> {
    return prisma.customerType.create({
      data: {
        name: data.name,
        allowsProductCategory: data.allowsProductCategory,
        organizationId: data.organizationId,
        isSystem: false,
        isActive: true,
      },
      select: customerTypeSelect,
    }) as Promise<ICustomerType>;
  }

  async update(
    id: string,
    data: UpdateCustomerTypeData,
  ): Promise<ICustomerType> {
    return prisma.customerType.update({
      where: { id },
      data,
      select: customerTypeSelect,
    }) as Promise<ICustomerType>;
  }

  async delete(id: string): Promise<void> {
    await prisma.customerType.delete({ where: { id } });
  }

  // Customer no longer links to CustomerType — always safe to delete.
  async countLinkedCustomers(_id: string): Promise<number> {
    return 0;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// TICKET CATEGORY REPOSITORY  (CRMMI-style — org-scoped, used on Ticket.categoryId)
// ══════════════════════════════════════════════════════════════════════════════

class TicketCategoryRepository {
  async findAll(
    f: TicketCategoryFilters,
  ): Promise<PaginatedResult<ITicketCategory>> {
    const skip = (f.page - 1) * f.limit;
    const where: Prisma.TicketCategoryWhereInput = {
      organizationId: f.organizationId,
      ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.ticketCategory.findMany({
        where,
        select: ticketCategorySelect,
        orderBy: { sortOrder: "asc" },
        skip,
        take: f.limit,
      }),
      prisma.ticketCategory.count({ where }),
    ]);

    return {
      data: data as ITicketCategory[],
      meta: buildMeta(total, f.page, f.limit),
    };
  }

  async findAllOptions(
    organizationId: string,
  ): Promise<ITicketCategoryOption[]> {
    return prisma.ticketCategory.findMany({
      where: { organizationId },
      select: { id: true, name: true, isDefault: true },
      orderBy: { sortOrder: "asc" },
    });
  }

  async findById(id: string): Promise<ITicketCategory | null> {
    return prisma.ticketCategory.findUnique({
      where: { id },
      select: ticketCategorySelect,
    }) as Promise<ITicketCategory | null>;
  }

  async findByName(
    name: string,
    organizationId: string,
  ): Promise<ITicketCategory | null> {
    return prisma.ticketCategory.findUnique({
      where: { organizationId_name: { organizationId, name } },
      select: ticketCategorySelect,
    }) as Promise<ITicketCategory | null>;
  }

  async create(data: CreateTicketCategoryData): Promise<ITicketCategory> {
    return prisma.ticketCategory.create({
      data: {
        name: data.name,
        sortOrder: data.sortOrder,
        organizationId: data.organizationId,
        isDefault: data.isDefault ?? false,
      },
      select: ticketCategorySelect,
    }) as Promise<ITicketCategory>;
  }

  async update(
    id: string,
    data: UpdateTicketCategoryData,
  ): Promise<ITicketCategory> {
    return prisma.ticketCategory.update({
      where: { id },
      data,
      select: ticketCategorySelect,
    }) as Promise<ITicketCategory>;
  }

  async delete(id: string): Promise<void> {
    await prisma.ticketCategory.delete({ where: { id } });
  }

  async countLinkedTickets(id: string): Promise<number> {
    return prisma.ticket.count({ where: { categoryId: id } });
  }
}

// ─── Singleton exports ────────────────────────────────────────────────────────
export const productCategoryRepository = new ProductCategoryRepository();
export const issueTypeRepository = new IssueTypeRepository();
export const jobTypeRepository = new JobTypeRepository();
export const customerCategoryRepository = new CustomerCategoryRepository();
// Add to singleton exports at the bottom of repository.mts:
export const customerTypeRepository = new CustomerTypeRepository();
export const ticketCategoryRepository = new TicketCategoryRepository();
