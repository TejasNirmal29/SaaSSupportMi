// src/redux/api/catalogApi.js
import { baseApi } from "@redux/api/baseApi";

// ─── Tag types to register on baseApi: ───────────────────────────────────────
//   "ProductCategories" | "IssueTypes" | "JobTypes" | "CustomerCategories"

export const catalogApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // ══════════════════════════════════════════════════════════════════════════
    // PRODUCT CATEGORIES   →  /productCategories
    // ══════════════════════════════════════════════════════════════════════════

    listProductCategories: builder.query({
      query: (params) => ({ url: "/productCategories", method: "GET", params }),
      providesTags: ["ProductCategories"],
    }),

    getProductCategoryOptions: builder.query({
      query: () => ({ url: "/productCategories/options", method: "GET" }),
      providesTags: ["ProductCategories"],
    }),

    getProductCategory: builder.query({
      query: (id) => `/productCategories/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "ProductCategories", id }],
    }),

    createProductCategory: builder.mutation({
      query: (body) => ({ url: "/productCategories", method: "POST", body }),
      invalidatesTags: ["ProductCategories"],
    }),

    updateProductCategory: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/productCategories/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "ProductCategories",
        { type: "ProductCategories", id },
      ],
    }),

    deleteProductCategory: builder.mutation({
      query: (id) => ({ url: `/productCategories/${id}`, method: "DELETE" }),
      invalidatesTags: ["ProductCategories"],
    }),

    // ══════════════════════════════════════════════════════════════════════════
    // ISSUE TYPES   →  /issueTypes
    // ══════════════════════════════════════════════════════════════════════════

    listIssueTypes: builder.query({
      query: (params) => ({ url: "/issueTypes", method: "GET", params }),
      providesTags: ["IssueTypes"],
    }),

    // Dropdown scoped to a product category — pass { productCategoryId }
    getIssueTypeOptions: builder.query({
      query: (params) => ({
        url: "/issueTypes/options",
        method: "GET",
        params,
      }),
      providesTags: ["IssueTypes"],
    }),

    getIssueType: builder.query({
      query: (id) => `/issueTypes/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "IssueTypes", id }],
    }),

    createIssueType: builder.mutation({
      query: (body) => ({ url: "/issueTypes", method: "POST", body }),
      invalidatesTags: ["IssueTypes"],
    }),

    updateIssueType: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/issueTypes/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "IssueTypes",
        { type: "IssueTypes", id },
      ],
    }),

    deleteIssueType: builder.mutation({
      query: (id) => ({ url: `/issueTypes/${id}`, method: "DELETE" }),
      invalidatesTags: ["IssueTypes"],
    }),

    // ══════════════════════════════════════════════════════════════════════════
    // JOB TYPES   →  /jobTypes
    // ══════════════════════════════════════════════════════════════════════════

    listJobTypes: builder.query({
      query: (params) => ({ url: "/jobTypes", method: "GET", params }),
      providesTags: ["JobTypes"],
    }),

    getJobTypeOptions: builder.query({
      query: () => ({ url: "/jobTypes/options", method: "GET" }),
      providesTags: ["JobTypes"],
    }),

    getJobType: builder.query({
      query: (id) => `/jobTypes/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "JobTypes", id }],
    }),

    createJobType: builder.mutation({
      query: (body) => ({ url: "/jobTypes", method: "POST", body }),
      invalidatesTags: ["JobTypes"],
    }),

    updateJobType: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/jobTypes/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "JobTypes",
        { type: "JobTypes", id },
      ],
    }),

    deleteJobType: builder.mutation({
      query: (id) => ({ url: `/jobTypes/${id}`, method: "DELETE" }),
      invalidatesTags: ["JobTypes"],
    }),

    // ══════════════════════════════════════════════════════════════════════════
    // CUSTOMER CATEGORIES   →  /customerCategories
    // ══════════════════════════════════════════════════════════════════════════

    listCustomerCategories: builder.query({
      query: (params) => ({
        url: "/customerCategories",
        method: "GET",
        params,
      }),
      providesTags: ["CustomerCategories"],
    }),

    getCustomerCategoryOptions: builder.query({
      query: () => ({ url: "/customerCategories/options", method: "GET" }),
      providesTags: ["CustomerCategories"],
    }),

    getCustomerCategory: builder.query({
      query: (id) => `/customerCategories/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "CustomerCategories", id }],
    }),

    createCustomerCategory: builder.mutation({
      query: (body) => ({ url: "/customerCategories", method: "POST", body }),
      invalidatesTags: ["CustomerCategories"],
    }),

    updateCustomerCategory: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/customerCategories/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "CustomerCategories",
        { type: "CustomerCategories", id },
      ],
    }),

    deleteCustomerCategory: builder.mutation({
      query: (id) => ({ url: `/customerCategories/${id}`, method: "DELETE" }),
      invalidatesTags: ["CustomerCategories"],
    }),
    // ══════════════════════════════════════════════════════════════════════════
    // CUSTOMER TYPES   →  /customerTypes
    // ══════════════════════════════════════════════════════════════════════════

    listCustomerTypes: builder.query({
      query: (params) => ({
        url: "/customerTypes",
        method: "GET",
        params,
      }),
      providesTags: ["CustomerTypes"],
    }),

    getCustomerTypeOptions: builder.query({
      query: () => ({ url: "/customerTypes/options", method: "GET" }),
      providesTags: ["CustomerTypes"],
    }),

    getCustomerType: builder.query({
      query: (id) => `/customerTypes/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "CustomerTypes", id }],
    }),

    createCustomerType: builder.mutation({
      query: (body) => ({ url: "/customerTypes", method: "POST", body }),
      invalidatesTags: ["CustomerTypes"],
    }),

    updateCustomerType: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/customerTypes/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "CustomerTypes",
        { type: "CustomerTypes", id },
      ],
    }),

    deleteCustomerType: builder.mutation({
      query: (id) => ({ url: `/customerTypes/${id}`, method: "DELETE" }),
      invalidatesTags: ["CustomerTypes"],
    }),

    // ══════════════════════════════════════════════════════════════════════════
    // TICKET CATEGORIES   →  /ticketCategories
    // ══════════════════════════════════════════════════════════════════════════

    listTicketCategories: builder.query({
      query: (params) => ({
        url: "/ticketCategories",
        method: "GET",
        params,
      }),
      providesTags: ["TicketCategories"],
    }),

    getTicketCategoryOptions: builder.query({
      query: () => ({ url: "/ticketCategories/options", method: "GET" }),
      providesTags: ["TicketCategories"],
    }),

    getTicketCategory: builder.query({
      query: (id) => `/ticketCategories/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "TicketCategories", id }],
    }),

    createTicketCategory: builder.mutation({
      query: (body) => ({ url: "/ticketCategories", method: "POST", body }),
      invalidatesTags: ["TicketCategories"],
    }),

    updateTicketCategory: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/ticketCategories/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "TicketCategories",
        { type: "TicketCategories", id },
      ],
    }),

    deleteTicketCategory: builder.mutation({
      query: (id) => ({ url: `/ticketCategories/${id}`, method: "DELETE" }),
      invalidatesTags: ["TicketCategories"],
    }),
  }),
});

export const {
  // Product Categories
  useListProductCategoriesQuery,
  useGetProductCategoryOptionsQuery,
  useGetProductCategoryQuery,
  useCreateProductCategoryMutation,
  useUpdateProductCategoryMutation,
  useDeleteProductCategoryMutation,
  // Issue Types
  useListIssueTypesQuery,
  useGetIssueTypeOptionsQuery,
  useGetIssueTypeQuery,
  useCreateIssueTypeMutation,
  useUpdateIssueTypeMutation,
  useDeleteIssueTypeMutation,
  // Job Types
  useListJobTypesQuery,
  useGetJobTypeOptionsQuery,
  useGetJobTypeQuery,
  useCreateJobTypeMutation,
  useUpdateJobTypeMutation,
  useDeleteJobTypeMutation,
  // Customer Categories
  useListCustomerCategoriesQuery,
  useGetCustomerCategoryOptionsQuery,
  useGetCustomerCategoryQuery,
  useCreateCustomerCategoryMutation,
  useUpdateCustomerCategoryMutation,
  useDeleteCustomerCategoryMutation,
  // Customer Types
  useListCustomerTypesQuery,
  useGetCustomerTypeOptionsQuery,
  useGetCustomerTypeQuery,
  useCreateCustomerTypeMutation,
  useUpdateCustomerTypeMutation,
  useDeleteCustomerTypeMutation,
  // Ticket Categories
  useListTicketCategoriesQuery,
  useGetTicketCategoryOptionsQuery,
  useGetTicketCategoryQuery,
  useCreateTicketCategoryMutation,
  useUpdateTicketCategoryMutation,
  useDeleteTicketCategoryMutation,
} = catalogApi;
