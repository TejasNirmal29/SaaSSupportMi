import supportRouter from "./support.router.mts";
import authRouter from "@/modules/auth/router.mts";
import ticketRouter from "@/modules/tickets/router.mts";
import usersRouter from "@/modules/users/router.mts";
import customerRouter from "@/modules/customer/router.mts";
import uploadRouter from "@/modules/uploads/router.mts";
import notificationsRouter from "@/modules/notifications/router.mts";
import reportsRouter from "@/modules/reports/router.mts";
import reminderRouter from "@/modules/reminders/router.mts";
import auditRouter from "@/modules/audit/router.mts";
import platformRouter from "@/modules/platform/router.mts";
import orgRoleRouter from "@/modules/orgRoles/router.mts";
import helpdeskRouter from "@/modules/helpdesk/router.mts";
import orgStructureRouter from "@/modules/orgStructure/router.mts";
import orgPlanRouter from "@/modules/orgPlan/router.mts";
import publicRouter from "@/modules/public/router.mts";
import vendorsRouter from "@/modules/vendors/router.mts";
import externalTicketsRouter from "@/modules/externalTickets/router.mts";
import {
  productCategoryRouter,
  issueTypeRouter,
  customerCategoryRouter,
  jobTypeRouter,
  customerTypeRouter,
  ticketCategoryRouter,
} from "@/modules/services/router.mts";
import { Router } from "express";
import webhooksRouter from "@/modules/webhooks/router.mts";

/**
 * Tickets-only API surface + platform SaaS console.
 * Removed mounts: warranty, expenses, bulkCustomers (legacy modules deleted).
 */
const routes: Record<string, Router> = {
  support: supportRouter,
  auth: authRouter,
  public: publicRouter,
  platform: platformRouter,
  orgRoles: orgRoleRouter,
  orgStructure: orgStructureRouter,
  orgPlan: orgPlanRouter,
  tickets: ticketRouter,
  vendors: vendorsRouter,
  "external-tickets": externalTicketsRouter,
  helpdesk: helpdeskRouter,
  agents: usersRouter,
  technicians: usersRouter, // legacy alias
  customers: customerRouter,
  uploads: uploadRouter,
  notifications: notificationsRouter,
  reminders: reminderRouter,
  reports: reportsRouter,
  audit: auditRouter,
  productCategories: productCategoryRouter,
  issueTypes: issueTypeRouter,
  customerCategories: customerCategoryRouter,
  jobTypes: jobTypeRouter,
  customerTypes: customerTypeRouter,
  ticketCategories: ticketCategoryRouter,
  webhooks: webhooksRouter,
};

export default routes;
