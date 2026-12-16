// src/redux/api/reportApi.js
import { baseApi } from "@redux/api/baseApi";

export const reportsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReportCapabilities: builder.query({
      query: () => "/reports/capabilities",
      transformResponse: (response) => response.data,
      providesTags: ["ReportCapabilities"],
    }),
    getVendorReport: builder.query({
      query: (params) => ({ url: "/reports/vendors", params }),
      providesTags: ["VendorReports"],
    }),
    // GET /reports/overview — super admin cross-entity KPIs
    getOverview: builder.query({
      query: (params = {}) => ({ url: "/reports/overview", params }),
      // FIX: providesTags must be an array (RTK Query spec)
      providesTags: ["Overview"],
    }),

    // GET /reports/technicians — list or detail (super admin; API path unchanged)
    getTechReport: builder.query({
      query: (params = {}) => ({ url: "/reports/technicians", params }),
      providesTags: ["TechReport"],
    }),

    // GET /reports/customers — list or detail (super admin)
    getCustomerReport: builder.query({
      query: (params = {}) => ({ url: "/reports/customers", params }),
      providesTags: ["CustomerReport"],
    }),

    // GET /reports/my-report — employee's own report (auth-scoped server-side)
    getMyReport: builder.query({
      query: (params = {}) => ({ url: "/reports/my-report", params }),
      providesTags: ["MyReport"],
    }),

    // ── Export ────────────────────────────────────────────────────────────────
    // GET /reports/export/leaderboard/{excel|csv}
    exportLeaderboard: builder.query({
      query: ({ format, ...params }) => ({
        url: `/reports/export/leaderboard/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),

    // GET /reports/export/site-overview/{excel|csv}
    exportSiteOverview: builder.query({
      query: ({ format, ...params }) => ({
        url: `/reports/export/site-overview/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),

    // GET /reports/export/technician-detail/{excel|csv}
    exportTechnicianDetail: builder.query({
      query: ({ format, ...params }) => ({
        url: `/reports/export/technician-detail/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),

    // GET /reports/export/customer-detail/{excel|csv}
    exportCustomerDetail: builder.query({
      query: ({ format, ...params }) => ({
        url: `/reports/export/customer-detail/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),
  }),
});

export const {
  useGetReportCapabilitiesQuery,
  useGetVendorReportQuery,
  useGetOverviewQuery,
  useGetTechReportQuery,
  useGetCustomerReportQuery,
  useGetMyReportQuery,
  useExportLeaderboardQuery,
  useExportSiteOverviewQuery,
  useExportTechnicianDetailQuery,
  useExportCustomerDetailQuery,
} = reportsApi;
