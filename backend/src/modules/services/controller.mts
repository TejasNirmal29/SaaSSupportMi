// src/modules/catalog/controller.mts
// ─────────────────────────────────────────────────────────────────────────────
// Single controller for: ProductCategory, IssueType, JobType, CustomerCategory
// ─────────────────────────────────────────────────────────────────────────────
import { Request, Response } from "express";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import {
  productCategoryService,
  issueTypeService,
  jobTypeService,
  customerCategoryService,
  customerTypeService,
  ticketCategoryService,
} from "./service.mts";
import type {
  // ProductCategory
  CreateProductCategoryDtoType,
  UpdateProductCategoryDtoType,
  ProductCategoryListQueryDtoType,
  // IssueType
  CreateIssueTypeDtoType,
  UpdateIssueTypeDtoType,
  IssueTypeListQueryDtoType,
  IssueTypeOptionQueryDtoType,
  // JobType
  CreateJobTypeDtoType,
  UpdateJobTypeDtoType,
  JobTypeListQueryDtoType,
  // CustomerCategory
  CreateCustomerCategoryDtoType,
  UpdateCustomerCategoryDtoType,
  CustomerCategoryListQueryDtoType,
  // Shared
  IdParamDtoType,
  // CustomerType
  CustomerTypeListQueryDtoType,
  CreateCustomerTypeDtoType,
  UpdateCustomerTypeDtoType,
  // TicketCategory
  CreateTicketCategoryDtoType,
  UpdateTicketCategoryDtoType,
  TicketCategoryListQueryDtoType,
} from "./dto.mts";

// ─── Request accessor helpers ─────────────────────────────────────────────────

function params<T>(req: Request): T {
  return ((req as AuthRequest).parsedParams ?? (req as any).parsedParams) as T;
}
function query<T>(req: Request): T {
  return ((req as AuthRequest).parsedQuery ?? (req as any).parsedQuery) as T;
}
function body<T>(req: Request): T {
  return ((req as any).parsedBody ?? req.body) as T;
}
function actor(req: Request) {
  return (req as AuthRequest).user;
}

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCT CATEGORY CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

class ProductCategoryController {
  // GET /product-categories
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await productCategoryService.getAll(
      query<ProductCategoryListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Product categories fetched successfully");
  };

  // GET /product-categories/options
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await productCategoryService.getOptions(actor(req));
    HttpResponse.ok(
      res,
      options,
      "Product category options fetched successfully",
    );
  };

  // GET /product-categories/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const category = await productCategoryService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, category, "Product category fetched successfully");
  };

  // POST /product-categories
  create = async (req: Request, res: Response): Promise<void> => {
    const category = await productCategoryService.create(
      body<CreateProductCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(
      res,
      category,
      "Product category created successfully",
    );
  };

  // PATCH /product-categories/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const category = await productCategoryService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateProductCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, category, "Product category updated successfully");
  };

  // DELETE /product-categories/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await productCategoryService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, null, "Product category deleted successfully");
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// ISSUE TYPE CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

class IssueTypeController {
  // GET /issue-types
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await issueTypeService.getAll(
      query<IssueTypeListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Issue types fetched successfully");
  };

  // GET /issue-types/options?productCategoryId=xxx
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await issueTypeService.getOptions(
      query<IssueTypeOptionQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, options, "Issue type options fetched successfully");
  };

  // GET /issue-types/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const issueType = await issueTypeService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, issueType, "Issue type fetched successfully");
  };

  // POST /issue-types
  create = async (req: Request, res: Response): Promise<void> => {
    const issueType = await issueTypeService.create(
      body<CreateIssueTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(res, issueType, "Issue type created successfully");
  };

  // PATCH /issue-types/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const issueType = await issueTypeService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateIssueTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, issueType, "Issue type updated successfully");
  };

  // DELETE /issue-types/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await issueTypeService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, null, "Issue type deleted successfully");
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// JOB TYPE CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

class JobTypeController {
  // GET /job-types
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await jobTypeService.getAll(
      query<JobTypeListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Job types fetched successfully");
  };

  // GET /job-types/options
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await jobTypeService.getOptions(actor(req));
    HttpResponse.ok(res, options, "Job type options fetched successfully");
  };

  // GET /job-types/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const jobType = await jobTypeService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, jobType, "Job type fetched successfully");
  };

  // POST /job-types
  create = async (req: Request, res: Response): Promise<void> => {
    const jobType = await jobTypeService.create(
      body<CreateJobTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(res, jobType, "Job type created successfully");
  };

  // PATCH /job-types/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const jobType = await jobTypeService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateJobTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, jobType, "Job type updated successfully");
  };

  // DELETE /job-types/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await jobTypeService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, null, "Job type deleted successfully");
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER CATEGORY CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

class CustomerCategoryController {
  // GET /customer-categories
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await customerCategoryService.getAll(
      query<CustomerCategoryListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Customer categories fetched successfully");
  };

  // GET /customer-categories/options
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await customerCategoryService.getOptions(actor(req));
    HttpResponse.ok(
      res,
      options,
      "Customer category options fetched successfully",
    );
  };

  // GET /customer-categories/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const category = await customerCategoryService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, category, "Customer category fetched successfully");
  };

  // POST /customer-categories
  create = async (req: Request, res: Response): Promise<void> => {
    const category = await customerCategoryService.create(
      body<CreateCustomerCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(
      res,
      category,
      "Customer category created successfully",
    );
  };

  // PATCH /customer-categories/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const category = await customerCategoryService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateCustomerCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, category, "Customer category updated successfully");
  };

  // DELETE /customer-categories/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await customerCategoryService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, null, "Customer category deleted successfully");
  };
}

class CustomerTypeController {
  // GET /customer-types
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await customerTypeService.getAll(
      query<CustomerTypeListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Customer types fetched successfully");
  };

  // GET /customer-types/options
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await customerTypeService.getOptions(actor(req));
    HttpResponse.ok(res, options, "Customer type options fetched successfully");
  };

  // GET /customer-types/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const type = await customerTypeService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, type, "Customer type fetched successfully");
  };

  // POST /customer-types
  create = async (req: Request, res: Response): Promise<void> => {
    const type = await customerTypeService.create(
      body<CreateCustomerTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(res, type, "Customer type created successfully");
  };

  // PATCH /customer-types/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const type = await customerTypeService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateCustomerTypeDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, type, "Customer type updated successfully");
  };

  // DELETE /customer-types/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await customerTypeService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, null, "Customer type deleted successfully");
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TICKET CATEGORY CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

class TicketCategoryController {
  // GET /ticketCategories
  getAll = async (req: Request, res: Response): Promise<void> => {
    const result = await ticketCategoryService.getAll(
      query<TicketCategoryListQueryDtoType>(req),
      actor(req),
    );
    HttpResponse.ok(res, result, "Ticket categories fetched successfully");
  };

  // GET /ticketCategories/options
  getOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await ticketCategoryService.getOptions(actor(req));
    HttpResponse.ok(
      res,
      options,
      "Ticket category options fetched successfully",
    );
  };

  // GET /ticketCategories/:id
  getById = async (req: Request, res: Response): Promise<void> => {
    const category = await ticketCategoryService.getById(
      params<IdParamDtoType>(req).id,
      actor(req),
    );
    HttpResponse.ok(res, category, "Ticket category fetched successfully");
  };

  // POST /ticketCategories
  create = async (req: Request, res: Response): Promise<void> => {
    const category = await ticketCategoryService.create(
      body<CreateTicketCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.created(res, category, "Ticket category created successfully");
  };

  // PATCH /ticketCategories/:id
  update = async (req: Request, res: Response): Promise<void> => {
    const category = await ticketCategoryService.update(
      params<IdParamDtoType>(req).id,
      body<UpdateTicketCategoryDtoType>(req),
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, category, "Ticket category updated successfully");
  };

  // DELETE /ticketCategories/:id
  delete = async (req: Request, res: Response): Promise<void> => {
    await ticketCategoryService.delete(
      params<IdParamDtoType>(req).id,
      actor(req),
      req.ip,
    );
    HttpResponse.ok(res, null, "Ticket category deleted successfully");
  };
}

// ─── Singleton exports ────────────────────────────────────────────────────────
export const productCategoryController = new ProductCategoryController();
export const issueTypeController = new IssueTypeController();
export const jobTypeController = new JobTypeController();
export const customerCategoryController = new CustomerCategoryController();

// Add to singleton exports at the bottom of controller.mts:
export const customerTypeController = new CustomerTypeController();
export const ticketCategoryController = new TicketCategoryController();
