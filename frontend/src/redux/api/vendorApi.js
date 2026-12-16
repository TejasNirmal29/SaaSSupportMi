import { baseApi } from "./baseApi";

export const vendorApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getVendors: builder.query({
      query: (params = {}) => ({ url: "/vendors", params }),
      providesTags: ["Vendors"],
    }),
    previewVendorImport: builder.mutation({
      query: body => ({ url: "/vendors/import/preview", method: "POST", body }),
    }),
    validateVendorImport: builder.mutation({
      query: body => ({ url: "/vendors/import/validate", method: "POST", body }),
    }),
    importVendors: builder.mutation({
      query: body => ({ url: "/vendors/import", method: "POST", body }),
      invalidatesTags: ["Vendors", "VendorReports"],
    }),
    createVendor: builder.mutation({
      query: (body) => ({ url: "/vendors", method: "POST", body }),
      invalidatesTags: ["Vendors", "VendorReports"],
    }),
    updateVendor: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/vendors/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Vendors", "VendorReports"],
    }),
    deactivateVendor: builder.mutation({
      query: (id) => ({ url: `/vendors/${id}`, method: "DELETE" }),
      invalidatesTags: ["Vendors", "VendorReports"],
    }),
    assignTicketToVendor: builder.mutation({
      query: ({ ticketId, ...body }) => ({ url: `/tickets/${ticketId}/assign-vendor`, method: "POST", body }),
      invalidatesTags: ["Tickets"],
    }),
    approveVendorRequest: builder.mutation({
      query: ({ ticketId, ...body }) => ({ url: `/tickets/${ticketId}/approve-vendor`, method: "POST", body }),
      invalidatesTags: ["Tickets"],
    }),
    revokeVendorAccess: builder.mutation({
      query: ({ ticketId, reason }) => ({ url: `/tickets/${ticketId}/revoke-vendor`, method: "POST", body: { reason } }),
      invalidatesTags: ["Tickets"],
    }),
    reviewVendorCompletion: builder.mutation({
      query: ({ ticketId, ...body }) => ({ url: `/tickets/${ticketId}/review-completion`, method: "POST", body }),
      invalidatesTags: ["Tickets"],
    }),
    reopenTicket: builder.mutation({
      query: ({ ticketId, reason }) => ({ url: `/tickets/${ticketId}/reopen`, method: "POST", body: { reason } }),
      invalidatesTags: ["Tickets"],
    }),
    getTicketVendorDetails: builder.query({
      query: (ticketId) => ({ url: `/tickets/${ticketId}/vendor-details` }),
      providesTags: ["Tickets"],
    }),
    resendVendorLink: builder.mutation({
      query: ({ ticketId, recipientEmail }) => ({
        url: `/tickets/${ticketId}/resend-vendor-link`,
        method: "POST",
        body: { recipientEmail },
      }),
      invalidatesTags: ["Tickets"],
    }),
    copyVendorLink: builder.mutation({
      query: ({ ticketId, recipientEmail }) => ({
        url: `/tickets/${ticketId}/copy-vendor-link`,
        method: "POST",
        body: { recipientEmail },
      }),
      invalidatesTags: ["Tickets"],
    }),
    convertTicket: builder.mutation({
      query: ({ ticketId, ...body }) => ({
        url: `/tickets/${ticketId}/convert`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Tickets"],
    }),
  }),
});

export const {
  useGetVendorsQuery,
  usePreviewVendorImportMutation,
  useValidateVendorImportMutation,
  useImportVendorsMutation,
  useCreateVendorMutation,
  useUpdateVendorMutation,
  useDeactivateVendorMutation,
  useAssignTicketToVendorMutation,
  useApproveVendorRequestMutation,
  useRevokeVendorAccessMutation,
  useReviewVendorCompletionMutation,
  useReopenTicketMutation,
  useGetTicketVendorDetailsQuery,
  useResendVendorLinkMutation,
  useCopyVendorLinkMutation,
  useConvertTicketMutation,
} = vendorApi;
