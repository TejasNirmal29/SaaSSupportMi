// src/modules/catalog/routes.mts
// ─────────────────────────────────────────────────────────────────────────────
// Routes for: ProductCategory, IssueType, JobType, CustomerCategory
// All routes require authentication. Write operations require SUPER_ADMIN.
// Read / options routes are open to both SUPER_ADMIN and TECHNICIAN.
// ─────────────────────────────────────────────────────────────────────────────
import { Router } from "express";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  productCategoryController,
  issueTypeController,
  jobTypeController,
  customerCategoryController,
  customerTypeController,
  ticketCategoryController,
} from "./controller.mts";
import {
  // ProductCategory
  CreateProductCategoryDto,
  UpdateProductCategoryDto,
  ProductCategoryListQueryDto,
  // IssueType
  CreateIssueTypeDto,
  UpdateIssueTypeDto,
  IssueTypeListQueryDto,
  IssueTypeOptionQueryDto,
  // JobType
  CreateJobTypeDto,
  UpdateJobTypeDto,
  JobTypeListQueryDto,
  // CustomerCategory
  CreateCustomerCategoryDto,
  UpdateCustomerCategoryDto,
  CustomerCategoryListQueryDto,
  // Shared
  IdParamDto,

  // CustomerType
  CreateCustomerTypeDto,
  UpdateCustomerTypeDto,
  CustomerTypeListQueryDto,
  // TicketCategory
  CreateTicketCategoryDto,
  UpdateTicketCategoryDto,
  TicketCategoryListQueryDto,
} from "./dto.mts";

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCT CATEGORY ROUTER  →  mounted at /api/product-categories
// ══════════════════════════════════════════════════════════════════════════════
export const productCategoryRouter = Router();
productCategoryRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options — lightweight dropdown (no pagination)
productCategoryRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  asyncHandler(productCategoryController.getOptions),
);

// GET / — paginated list with optional search
productCategoryRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(ProductCategoryListQueryDto, "query"),
  asyncHandler(productCategoryController.getAll),
);

// GET /:id — single record detail
productCategoryRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IdParamDto, "params"),
  asyncHandler(productCategoryController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────

// POST / — create
productCategoryRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateProductCategoryDto),
  asyncHandler(productCategoryController.create),
);

// PATCH /:id — partial update (name, sortOrder)
productCategoryRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateProductCategoryDto),
  asyncHandler(productCategoryController.update),
);

// DELETE /:id — hard delete (blocked if tickets/warranties exist)
productCategoryRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(productCategoryController.delete),
);

// ══════════════════════════════════════════════════════════════════════════════
// ISSUE TYPE ROUTER  →  mounted at /api/issue-types
// ══════════════════════════════════════════════════════════════════════════════
export const issueTypeRouter = Router();
issueTypeRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options?productCategoryId=xxx — dropdown scoped to a product category
issueTypeRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IssueTypeOptionQueryDto, "query"),
  asyncHandler(issueTypeController.getOptions),
);

// GET / — paginated list with optional search + productCategoryId filter
issueTypeRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IssueTypeListQueryDto, "query"),
  asyncHandler(issueTypeController.getAll),
);

// GET /:id — single record detail
issueTypeRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IdParamDto, "params"),
  asyncHandler(issueTypeController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────

// POST / — create (productCategoryId required in body)
issueTypeRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateIssueTypeDto),
  asyncHandler(issueTypeController.create),
);

// PATCH /:id — partial update (name, description, sortOrder)
// Note: productCategoryId cannot be changed after creation
issueTypeRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateIssueTypeDto),
  asyncHandler(issueTypeController.update),
);

// DELETE /:id — hard delete (blocked if tickets exist)
issueTypeRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(issueTypeController.delete),
);

// ══════════════════════════════════════════════════════════════════════════════
// JOB TYPE ROUTER  →  mounted at /api/job-types
// ══════════════════════════════════════════════════════════════════════════════
export const jobTypeRouter = Router();
jobTypeRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options — lightweight dropdown (mandatory on ticket form)
jobTypeRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  asyncHandler(jobTypeController.getOptions),
);

// GET / — paginated list with optional search
jobTypeRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(JobTypeListQueryDto, "query"),
  asyncHandler(jobTypeController.getAll),
);

// GET /:id — single record detail
jobTypeRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IdParamDto, "params"),
  asyncHandler(jobTypeController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────

// POST / — create
jobTypeRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateJobTypeDto),
  asyncHandler(jobTypeController.create),
);

// PATCH /:id — partial update (name, sortOrder)
jobTypeRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateJobTypeDto),
  asyncHandler(jobTypeController.update),
);

// DELETE /:id — hard delete (blocked if tickets exist; jobTypeId is mandatory on tickets)
jobTypeRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(jobTypeController.delete),
);

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER CATEGORY ROUTER  →  mounted at /api/customer-categories
// ══════════════════════════════════════════════════════════════════════════════
export const customerCategoryRouter = Router();
customerCategoryRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options — dropdown: returns { id, name, prefix } for customer form auto-fill
customerCategoryRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  asyncHandler(customerCategoryController.getOptions),
);

// GET / — paginated list with optional search
customerCategoryRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(CustomerCategoryListQueryDto, "query"),
  asyncHandler(customerCategoryController.getAll),
);

// GET /:id — single record detail
customerCategoryRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IdParamDto, "params"),
  asyncHandler(customerCategoryController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────

// POST / — create (prefix auto-uppercased in DTO)
customerCategoryRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateCustomerCategoryDto),
  asyncHandler(customerCategoryController.create),
);

// PATCH /:id — partial update (name, prefix, isDefault)
customerCategoryRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateCustomerCategoryDto),
  asyncHandler(customerCategoryController.update),
);

// DELETE /:id — hard delete (blocked if customers are linked)
customerCategoryRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(customerCategoryController.delete),
);

export const customerTypeRouter = Router();
customerTypeRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options — dropdown: returns { id, name } for customer form auto-fill
customerTypeRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  asyncHandler(customerTypeController.getOptions),
);

// GET / — paginated list with optional search
customerTypeRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(CustomerTypeListQueryDto, "query"),
  asyncHandler(customerTypeController.getAll),
);

// GET /:id — single record detail
customerTypeRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ),
  validate(IdParamDto, "params"),
  asyncHandler(customerTypeController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────
// POST / — create
customerTypeRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateCustomerTypeDto),
  asyncHandler(customerTypeController.create),
);
// PATCH /:id — partial update (name)
customerTypeRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateCustomerTypeDto),
  asyncHandler(customerTypeController.update),
);
// DELETE /:id — hard delete (blocked if customers are linked)
customerTypeRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(customerTypeController.delete),
);

// ══════════════════════════════════════════════════════════════════════════════
// TICKET CATEGORY ROUTER  →  mounted at /api/ticketCategories
// ══════════════════════════════════════════════════════════════════════════════
export const ticketCategoryRouter = Router();
ticketCategoryRouter.use(authMiddleware);

// ── Read (SUPER_ADMIN + TECHNICIAN) ──────────────────────────────────────────

// GET /options — lightweight dropdown (no pagination) — used on ticket create form
ticketCategoryRouter.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ, P.TICKETS_READ, P.TICKETS_CREATE),
  asyncHandler(ticketCategoryController.getOptions),
);

// GET / — paginated list with optional search
ticketCategoryRouter.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ, P.TICKETS_READ, P.TICKETS_CREATE),
  validate(TicketCategoryListQueryDto, "query"),
  asyncHandler(ticketCategoryController.getAll),
);

// GET /:id — single record detail
ticketCategoryRouter.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CATALOG_READ, P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(ticketCategoryController.getById),
);

// ── Write (SUPER_ADMIN only) ──────────────────────────────────────────────────

// POST / — create
ticketCategoryRouter.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(CreateTicketCategoryDto),
  asyncHandler(ticketCategoryController.create),
);

// PATCH /:id — partial update (name, sortOrder, isDefault)
ticketCategoryRouter.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateTicketCategoryDto),
  asyncHandler(ticketCategoryController.update),
);

// DELETE /:id — hard delete (blocked if tickets are linked)
ticketCategoryRouter.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CATALOG_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(ticketCategoryController.delete),
);
