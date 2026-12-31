import { baseApi } from "@redux/api/baseApi";

export const platformApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPlanPricePreview: builder.query({
      query: (params) => ({ url: "/platform/plan-price-preview", params }),
    }),
    getPlatformDashboard: builder.query({
      query: () => ({ url: "/platform/dashboard", method: "GET" }),
      providesTags: ["PlatformDashboard"],
    }),

    listPlans: builder.query({
      query: () => ({
        url: "/platform/plans",
        method: "GET",
      }),
      providesTags: [{ type: "Plans", id: "LIST" }],
    }),

    createPlan: builder.mutation({
      query: (body) => ({
        url: "/platform/plans",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Plans", id: "LIST" }, "PlatformDashboard"],
    }),

    updatePlan: builder.mutation({
      query: ({ code, ...body }) => ({
        url: `/platform/plans/${code}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [{ type: "Plans", id: "LIST" }, "PlatformDashboard"],
    }),
    syncPlanRazorpayMappings: builder.mutation({
      query: (code) => ({
        url: `/platform/plans/${code}/sync-razorpay-mappings`,
        method: "POST",
      }),
      invalidatesTags: [{ type: "Plans", id: "LIST" }],
    }),
    listEnterpriseQuotes: builder.query({
      query: () => ({ url: "/platform/enterprise-quotes" }),
      providesTags: ["EnterpriseQuotes"],
    }),
    updateEnterpriseQuote: builder.mutation({
      query: ({ id, status }) => ({ url: `/platform/enterprise-quotes/${id}`, method: "PATCH", body: { status } }),
      invalidatesTags: ["EnterpriseQuotes"],
    }),
    listEnterpriseOffers: builder.query({
      query: () => ({ url: "/platform/enterprise-offers" }),
      providesTags: ["EnterpriseOffers"],
    }),
    createEnterpriseOffer: builder.mutation({
      query: (body) => ({ url: "/platform/enterprise-offers", method: "POST", body }),
      invalidatesTags: ["EnterpriseOffers", "Plans"],
    }),
    updateEnterpriseOffer: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/platform/enterprise-offers/${id}`, method: "PATCH", body }),
      invalidatesTags: ["EnterpriseOffers", "Plans"],
    }),

    listOrganizations: builder.query({
      query: () => ({
        url: "/platform/organizations",
        method: "GET",
      }),
      providesTags: (result) => {
        const list = result?.data;
        return list
          ? [
              ...list.map((item) => ({
                type: "Organizations",
                id: item.id,
              })),
              { type: "Organizations", id: "LIST" },
            ]
          : [{ type: "Organizations", id: "LIST" }];
      },
    }),

    getOrganization: builder.query({
      query: (id) => ({
        url: `/platform/organizations/${id}`,
        method: "GET",
      }),
      providesTags: (_result, _error, id) => [{ type: "Organizations", id }],
    }),

    createOrganization: builder.mutation({
      query: (body) => ({
        url: "/platform/organizations",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Organizations", id: "LIST" },
        "PlatformDashboard",
      ],
    }),

    updateOrganization: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/platform/organizations/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Organizations", id: "LIST" },
        { type: "Organizations", id },
        "PlatformDashboard",
      ],
    }),

    suspendOrganization: builder.mutation({
      query: (id) => ({
        url: `/platform/organizations/${id}/suspend`,
        method: "POST",
      }),
      invalidatesTags: (_r, _e, id) => [
        { type: "Organizations", id: "LIST" },
        { type: "Organizations", id },
        "PlatformDashboard",
      ],
    }),

    activateOrganization: builder.mutation({
      query: (id) => ({
        url: `/platform/organizations/${id}/activate`,
        method: "POST",
      }),
      invalidatesTags: (_r, _e, id) => [
        { type: "Organizations", id: "LIST" },
        { type: "Organizations", id },
        "PlatformDashboard",
      ],
    }),

    assignPlan: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/platform/organizations/${id}/assign-plan`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: "Organizations", id: "LIST" },
        { type: "Organizations", id },
      ],
    }),

    listPlatformOperators: builder.query({
      query: () => ({ url: "/platform/operators", method: "GET" }),
      providesTags: [{ type: "PlatformOperators", id: "LIST" }],
    }),

    createPlatformOperator: builder.mutation({
      query: (body) => ({
        url: "/platform/operators",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "PlatformOperators", id: "LIST" }],
    }),

    updatePlatformOperator: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/platform/operators/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [{ type: "PlatformOperators", id: "LIST" }],
    }),

    togglePlatformOperator: builder.mutation({
      query: (id) => ({
        url: `/platform/operators/${id}/toggle`,
        method: "PATCH",
      }),
      invalidatesTags: [{ type: "PlatformOperators", id: "LIST" }],
    }),

    listPlatformAudit: builder.query({
      query: (params) => ({
        url: "/platform/audit",
        method: "GET",
        params,
      }),
      providesTags: [{ type: "PlatformAudit", id: "LIST" }],
    }),

    getPlatformAudit: builder.query({
      query: (id) => ({
        url: `/platform/audit/${id}`,
        method: "GET",
      }),
    }),
  }),
});

export const {
  useGetPlanPricePreviewQuery,
  useGetPlatformDashboardQuery,
  useListPlansQuery,
  useCreatePlanMutation,
  useUpdatePlanMutation,
  useSyncPlanRazorpayMappingsMutation,
  useListEnterpriseQuotesQuery,
  useUpdateEnterpriseQuoteMutation,
  useListEnterpriseOffersQuery,
  useCreateEnterpriseOfferMutation,
  useUpdateEnterpriseOfferMutation,
  useListOrganizationsQuery,
  useGetOrganizationQuery,
  useCreateOrganizationMutation,
  useUpdateOrganizationMutation,
  useSuspendOrganizationMutation,
  useActivateOrganizationMutation,
  useAssignPlanMutation,
  useListPlatformOperatorsQuery,
  useCreatePlatformOperatorMutation,
  useUpdatePlatformOperatorMutation,
  useTogglePlatformOperatorMutation,
  useListPlatformAuditQuery,
  useGetPlatformAuditQuery,
} = platformApi;
