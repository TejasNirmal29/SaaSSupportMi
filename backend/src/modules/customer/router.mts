// src/modules/customer/router.mts
import { Router } from "express";
import customerController from "./controller.mts";
import authMiddleware, {
  requireRole,
  requirePermission,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  CreateCustomerDto,
  QuickCreateCustomerDto,
  UpdateCustomerDto,
  CustomerListQueryDto,
  IdParamDto,
  CustomerSearchQueryDto,
  SoftDeleteCustomerDto,
} from "./dto.mts";

const router = Router();
router.use(authMiddleware);

router.get(
  "/search",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerSearchQueryDto, "query"),
  asyncHandler(customerController.search),
);

router.get(
  "/search-lite",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerSearchQueryDto, "query"),
  asyncHandler(customerController.searchLite),
);

router.get(
  "/options",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  asyncHandler(customerController.getCustomerOptions),
);

router.get(
  "/export/excel",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersExcel),
);

router.get(
  "/export/csv",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersCsv),
);

router.get(
  "/export/pdf",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.exportCustomersPdf),
);

router.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(CustomerListQueryDto, "query"),
  asyncHandler(customerController.getAllCustomers),
);

router.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(customerController.getCustomerById),
);

// Minimal-field create used inline from ticket creation (channel=EXTERNAL)
router.post(
  "/quick",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.CONTACTS_WRITE),
  validate(QuickCreateCustomerDto),
  asyncHandler(customerController.quickCreateCustomer),
);

router.post(
  "/",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(CreateCustomerDto),
  asyncHandler(customerController.createCustomer),
);

router.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  validate(UpdateCustomerDto),
  asyncHandler(customerController.updateCustomer),
);

router.post(
  "/:id/restore",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  asyncHandler(customerController.restoreCustomer),
);

router.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.CONTACTS_WRITE),
  validate(IdParamDto, "params"),
  validate(SoftDeleteCustomerDto),
  asyncHandler(customerController.deleteCustomer),
);

export default router;
