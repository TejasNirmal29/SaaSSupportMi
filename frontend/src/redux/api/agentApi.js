import { baseApi } from "@redux/api/baseApi";

export const agentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // GET /agents
    listAgents: builder.query({
      query: (params) => ({
        url: "/agents",
        method: "GET",
        params,
      }),
      providesTags: ["Agents"],
    }),

    // GET /agents/options
    getAgentOptions: builder.query({
      query: (params) => ({
        url: "/agents/options",
        method: "GET",
        params,
      }),
      providesTags: (result, error, params) => [
        { type: "Agents", id: `OPTIONS-${params?.branchId ?? "ALL"}` },
      ],
    }),

    // GET /agents/:id
    getAgent: builder.query({
      query: (id) => `/agents/${id}`,
      transformResponse: (response) => response.data,
      providesTags: (result, error, id) => [{ type: "Agents", id }],
    }),

    // GET /agents/profile (current authenticated user)
    getAgentProfile: builder.query({
      query: () => ({ url: "/agents/profile", method: "GET" }),
      transformResponse: (response) => response.data,
      providesTags: ["AUTH"],
    }),

    // POST /agents
    createAgent: builder.mutation({
      query: (body) => ({
        url: "/agents",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Agents"],
    }),

    // PATCH /agents/:id
    updateAgent: builder.mutation({
      query: ({ id, ...payload }) => ({
        url: `/agents/${id}`,
        method: "PATCH",
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [
        "Agents",
        { type: "Agents", id },
        { type: "Agents", id: "OPTIONS" },
      ],
    }),

    // DELETE /agents/:id
    deleteAgent: builder.mutation({
      query: (id) => ({
        url: `/agents/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Agents"],
    }),

    // PATCH /agents/profile (for logged-in agent)
    updateAgentProfile: builder.mutation({
      query: (body) => ({
        url: "/agents/profile",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AUTH"],
    }),

    // ── Export ────────────────────────────────────────────────────────────────
    // GET /agents/export/excel | csv | pdf
    exportAgents: builder.query({
      query: ({ format, ...params }) => ({
        url: `/agents/export/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),

    previewEmployeeImport: builder.mutation({
      query: (formData) => ({ url: "/agents/import/preview", method: "POST", body: formData }),
    }),
    validateEmployeeImport: builder.mutation({
      query: (body) => ({ url: "/agents/import/validate", method: "POST", body }),
    }),
    importEmployees: builder.mutation({
      query: (body) => ({ url: "/agents/import", method: "POST", body }),
      invalidatesTags: ["Agents"],
    }),
    resendEmployeeInvitations: builder.mutation({
      query: (body) => ({ url: "/agents/import/invitations/resend", method: "POST", body }),
    }),
  }),
});

export const {
  useListAgentsQuery,
  useGetAgentOptionsQuery,
  useGetAgentQuery,
  useGetAgentProfileQuery,
  useCreateAgentMutation,
  useUpdateAgentMutation,
  useDeleteAgentMutation,
  useUpdateAgentProfileMutation,
  useExportAgentsQuery,
  usePreviewEmployeeImportMutation,
  useValidateEmployeeImportMutation,
  useImportEmployeesMutation,
  useResendEmployeeInvitationsMutation,
} = agentApi;
