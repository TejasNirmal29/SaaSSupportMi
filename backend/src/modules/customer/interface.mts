// src/modules/customer/interface.mts

export interface ICustomer {
  id: string;
  customerId: string;
  organizationId: string;
  companyName: string;
  pocName: string;
  pocPhone: string;
  pocEmail: string;
  city: string;
  address: string | null;
  gmapLink: string | null;
  isActive: boolean;
  portalEnabled: boolean;
  totalTickets: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  deletedByUserId: string | null;
  deleteReason: string | null;
  restoredAt: Date | null;
  restoredByUserId: string | null;
}

export interface CustomerOption {
  id: string;
  customerId: string;
  companyName: string;
  pocName: string;
  pocPhone: string;
  city: string;
}

export interface ICustomerRepository {
  findAll(filters: CustomerFilters): Promise<PaginatedCustomers>;
  findOptions(organizationId: string): Promise<CustomerOption[]>;
  findById(id: string): Promise<ICustomer | null>;
  findByIdIncludingDeleted(id: string): Promise<ICustomer | null>;
  create(data: CreateCustomerData): Promise<ICustomer>;
  update(id: string, data: UpdateCustomerData): Promise<ICustomer>;
  softDelete(id: string, userId: string, reason?: string): Promise<void>;
  restore(id: string, userId: string): Promise<ICustomer>;
}

export interface CreateCustomerData {
  customerId: string;
  companyName: string;
  pocName: string;
  pocPhone: string;
  pocEmail: string;
  city: string;
  address?: string | null;
  gmapLink?: string | null;
  organizationId: string;
  portalEnabled?: boolean;
}

export interface UpdateCustomerData {
  companyName?: string;
  pocName?: string;
  pocPhone?: string;
  pocEmail?: string;
  city?: string;
  address?: string | null;
  gmapLink?: string | null;
  isActive?: boolean;
  portalEnabled?: boolean;
}

export interface CustomerFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
  city?: string;
  isActive?: boolean;
  pocPhone?: string;
  pocEmail?: string;
}

export interface PaginatedCustomers {
  data: ICustomer[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ICustomerSearchResult {
  id: string;
  customerId: string;
  companyName: string;
  pocName: string;
  pocPhone: string;
  pocEmail: string;
  city: string;
}
