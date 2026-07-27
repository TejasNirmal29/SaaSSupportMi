import { baseApi } from "@redux/api/baseApi";

export const auditApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listAuditLogs: builder.query({
      query: (params) => ({ url: "/audit", method: "GET", params }),
      providesTags: ["AuditLogs"],
    }),

    getAuditLog: builder.query({
      query: (id) => ({ url: `/audit/${id}`, method: "GET" }),
      providesTags: (result, error, id) => [{ type: "AuditLogs", id }],
    }),
  }),
});

export const { useListAuditLogsQuery, useGetAuditLogQuery } = auditApi;
