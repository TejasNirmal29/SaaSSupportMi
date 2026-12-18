import { createApi } from "@reduxjs/toolkit/query/react";
import https from "@services/https";
import { toUserMessage } from "@helpers/apiErrors";

const axiosBaseQuery =
  ({ baseUrl } = { baseUrl: "" }) =>
  async (args) => {
    try {
      const request = typeof args === "string" ? { url: args } : args;
      const { url, method = "GET", data, body, params, headers, timeout } = request;

      const result = await https({
        url: baseUrl + url,
        method,
        data: data ?? body,
        params,
        headers: method.toUpperCase() === "POST" && url.startsWith("/orgPlan/billing/") && !url.endsWith("/welcome/dismiss")
          ? { ...headers, "Idempotency-Key": crypto.randomUUID() }
          : headers,
        timeout,
      });
      return { data: result };
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn("[api]", toUserMessage(err), err);
      }

      // Normalized shape for RTK Query + existing Helpers.errorHandler call sites
      return {
        error: {
          status: err?.status || err?.statusCode || err?.response?.status,
          messages: err?.messages ?? [toUserMessage(err)],
          data: err,
        },
      };
    }
  };

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: axiosBaseQuery(),
  tagTypes: [
    "User",
    "Tickets",
    "Services",
    "Agents",
    "Reminders",
    "UnreadCount",
    "Notifications",
    "NotificationCount",
    "AuditLogs",
    "Organizations",
    "Plans",
    "OrgPlan",
    "OrgBilling",
    "EnterpriseQuotes",
    "EnterpriseOffers",
    "PlatformDashboard",
    "PlatformOperators",
    "PlatformAudit",
    "Helpdesk",
    "HelpdeskSettings",
    "ReportCapabilities",
    "Vendors",
    "VendorReports",
    "HelpdeskViews",
    "CannedResponses",
    "TicketCategories",
    "MyBranches",
    "Overview",
    "TechReport",
    "CustomerReport",
    "Customers",
    "MyReport",
  ],
  endpoints: () => ({}),
});
