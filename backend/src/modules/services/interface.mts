// src/modules/catalog/interface.mts
// ─────────────────────────────────────────────────────────────────────────────
// Shared interfaces for: ProductCategory, IssueType, JobType, CustomerCategory
// ─────────────────────────────────────────────────────────────────────────────

// ─── Generic pagination wrapper ───────────────────────────────────────────────
export interface PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// ─── Generic option (dropdown) ────────────────────────────────────────────────
export interface IOption {
  id: string;
  name: string;
  isOther: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCT CATEGORY
// ════════════════════════════════════════════════════════════════════════════════

export interface IProductCategory {
  id: string;
  name: string;
  isDefault: boolean;
  isOther: boolean;
  sortOrder: number;
  organizationId: string;
}

export interface IProductCategoryOption extends IOption {}

export interface CreateProductCategoryData {
  name: string;
  sortOrder: number;
  organizationId: string;
}

export interface UpdateProductCategoryData {
  name?: string;
  sortOrder?: number;
}

export interface ProductCategoryFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// ISSUE TYPE
// ══════════════════════════════════════════════════════════════════════════════

export interface IIssueType {
  id: string;
  name: string;
  isDefault: boolean;
  isOther: boolean;
  sortOrder: number;
  productCategoryId: string;
  productCategory: { id: string; name: string; organizationId: string };
}

export interface IIssueTypeOption {
  id: string;
  name: string;
}

export interface CreateIssueTypeData {
  name: string;
  sortOrder: number;
  productCategoryId: string;
}

export interface UpdateIssueTypeData {
  name?: string;
  sortOrder?: number;
}

export interface IssueTypeFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
  productCategoryId?: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// JOB TYPE
// ══════════════════════════════════════════════════════════════════════════════

export interface IJobType {
  id: string;
  name: string;
  isDefault: boolean;
  isOther?: boolean;
  sortOrder: number;
  organizationId: string;
}

export interface IJobTypeOption extends IOption {}

export interface CreateJobTypeData {
  name: string;
  sortOrder: number;
  organizationId: string;
}

export interface UpdateJobTypeData {
  name?: string;
  sortOrder?: number;
}

export interface JobTypeFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER CATEGORY
// ══════════════════════════════════════════════════════════════════════════════

export interface ICustomerCategory {
  id: string;
  name: string;
  isDefault: boolean;
  organizationId: string;
  createdAt?: Date;
}

export interface ICustomerCategoryOption {
  id: string;
  name: string;
}

export interface CreateCustomerCategoryData {
  name: string;
  isDefault: boolean;
  organizationId: string;
}

export interface UpdateCustomerCategoryData {
  name?: string;
  isDefault?: boolean;
}

export interface CustomerCategoryFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER TYPE  — append to catalog/interface.mts
// ══════════════════════════════════════════════════════════════════════════════

export interface ICustomerType {
  id: string;
  name: string;
  allowsProductCategory: boolean;
  isSystem: boolean;
  isActive: boolean;
  organizationId: string;
}

export interface ICustomerTypeOption {
  id: string;
  name: string;
  allowsProductCategory: boolean;
  isDefault?: boolean; // only populated when isDefault flag exists on row
}

export interface CreateCustomerTypeData {
  name: string;
  allowsProductCategory: boolean;
  organizationId: string;
}

export interface UpdateCustomerTypeData {
  name?: string;
  allowsProductCategory?: boolean;
  isActive?: boolean;
}

export interface CustomerTypeFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
  isActive?: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// TICKET CATEGORY  (CRMMI-style — used directly on Ticket.categoryId)
// ══════════════════════════════════════════════════════════════════════════════

export interface ITicketCategory {
  id: string;
  name: string;
  isDefault: boolean;
  sortOrder: number;
  organizationId: string;
}

export interface ITicketCategoryOption {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface CreateTicketCategoryData {
  name: string;
  sortOrder: number;
  organizationId: string;
  isDefault?: boolean;
}

export interface UpdateTicketCategoryData {
  name?: string;
  sortOrder?: number;
  isDefault?: boolean;
}

export interface TicketCategoryFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
}
