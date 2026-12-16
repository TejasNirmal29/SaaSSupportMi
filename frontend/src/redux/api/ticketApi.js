// src/redux/api/ticketApi.js
import { baseApi } from "@redux/api/baseApi";

export const ticketApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listVendorEligibleTickets: builder.query({
      query: (params) => ({ url: "/tickets/vendor-eligible", params }),
      transformResponse: (res) => res.data,
      providesTags: ["Tickets"],
    }),
    assignExistingVendor: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/tickets/${id}/assign-existing-vendor`, method: "POST", body }),
      invalidatesTags: ["Tickets", "VendorReports"],
    }),
    // ── Create ─────────────────────────────────────────────────────────────────
    // POST /tickets  (ORG_ADMIN + EMPLOYEE)
    createTicket: builder.mutation({
      query: (body) => ({ url: "/tickets", method: "POST", body }),
      transformResponse: (res) => res.data,
      invalidatesTags: ["Tickets"],
    }),

    // ── List ───────────────────────────────────────────────────────────────────
    // GET /tickets  (ORG_ADMIN → all | EMPLOYEE → scoped by visibility)
    listTickets: builder.query({
      query: (params) => ({ url: "/tickets", method: "GET", params }),
      providesTags: ["Tickets"],
    }),

    // ── Detail ─────────────────────────────────────────────────────────────────
    // GET /tickets/:id
    getTicket: builder.query({
      query: (id) => `/tickets/${id}`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [{ type: "Tickets", id }],
    }),

    // ── Status history ─────────────────────────────────────────────────────────
    // GET /tickets/:id/history
    getTicketHistory: builder.query({
      query: (id) => `/tickets/${id}/history`,
      transformResponse: (res) => res.data,
      providesTags: (result, error, id) => [
        { type: "Tickets", id, suffix: "history" },
      ],
    }),

    // ── Update fields (ORG_ADMIN only) ───────────────────────────────────────
    // PATCH /tickets/:id  — JSON body: priority, subject, description,
    //   categoryId, departmentId, serviceLocation, secondaryPhone, dueAt
    updateTicket: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/tickets/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
      ],
    }),

    // ── Assign user / assignee (ORG_ADMIN only) ───────────────────────────────
    // PATCH /tickets/:id/assign  — body: { technicianIds: [...] } or { technicianId }
    // (API still accepts technicianId(s) for compat; also accepts assigneeId(s))
    assignUser: builder.mutation({
      query: ({ id, technicianId, technicianIds, assigneeId, assigneeIds }) => ({
        url: `/tickets/${id}/assign`,
        method: "PATCH",
        body: assigneeIds
          ? { assigneeIds }
          : assigneeId
            ? { assigneeId }
            : technicianIds
              ? { technicianIds }
              : { technicianId },
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
      ],
    }),

    removeUser: builder.mutation({
      query: ({ id, technicianId, assigneeId }) => ({
        url: `/tickets/${id}/remove-technician`,
        method: "PATCH",
        body: assigneeId ? { assigneeId } : { technicianId },
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
      ],
    }),

    // ── Update status (ORG_ADMIN + EMPLOYEE) ───────────────────────────────
    // PATCH /tickets/:id/status  — FormData: status, note?, proofPhotos[]
    // Only PENDING or IN_PROGRESS allowed — use closeTicket for DONE
    updateTicketStatus: builder.mutation({
      query: ({ id, body }) => ({
        url: `/tickets/${id}/status`,
        method: "PATCH",
        body, // FormData — browser sets Content-Type automatically
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
        "Overview",
        "TechReport",
        "CustomerReport",
        "MyReport",
      ],
    }),

    // ── Close ticket (ORG_ADMIN + EMPLOYEE assigned) ───────────────────────
    // PATCH /tickets/:id/close  — FormData: resolution, note?, proofPhotos[]
    closeTicket: builder.mutation({
      query: ({ id, body }) => ({
        url: `/tickets/${id}/close`,
        method: "PATCH",
        body, // FormData
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
        "Overview",
        "TechReport",
        "CustomerReport",
        "MyReport",
      ],
    }),

    // ── Delete (ORG_ADMIN + isSystemAdmin only) ──────────────────────────────
    // DELETE /tickets/:id
    deleteTicket: builder.mutation({
      query: (id) => ({ url: `/tickets/${id}`, method: "DELETE" }),
      invalidatesTags: ["Tickets"],
    }),

    // ── Restore (ORG_ADMIN + isSystemAdmin only) ─────────────────────────────
    // POST /tickets/:id/restore
    restoreTicket: builder.mutation({
      query: (id) => ({ url: `/tickets/${id}/restore`, method: "POST" }),
      invalidatesTags: ["Tickets"],
    }),

    // ── Comments ───────────────────────────────────────────────────────────────
    getTicketComments: builder.query({
      query: (id) => `/tickets/${id}/comments`,
      transformResponse: (res) => res.data ?? res,
      providesTags: (result, error, id) => [
        { type: "Tickets", id, suffix: "comments" },
      ],
    }),

    addTicketComment: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/tickets/${id}/comments`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "Tickets",
        { type: "Tickets", id },
        { type: "Tickets", id, suffix: "comments" },
      ],
    }),

    // ── Attachments ────────────────────────────────────────────────────────────
    getTicketAttachments: builder.query({
      query: (id) => `/tickets/${id}/attachments`,
      transformResponse: (res) => res.data ?? res,
      providesTags: (result, error, id) => [
        { type: "Tickets", id, suffix: "attachments" },
      ],
    }),

    addTicketAttachment: builder.mutation({
      query: ({ id, formData }) => ({
        url: `/tickets/${id}/attachments`,
        method: "POST",
        body: formData,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tickets", id, suffix: "attachments" },
      ],
    }),

    // ── Export ────────────────────────────────────────────────────────────────
    // GET /tickets/export/excel | csv | pdf
    exportTickets: builder.query({
      query: ({ format, ...params }) => ({
        url: `/tickets/export/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),
  }),
});

export const {
  useListVendorEligibleTicketsQuery,
  useAssignExistingVendorMutation,
  useCreateTicketMutation,
  useListTicketsQuery,
  useGetTicketQuery,
  useGetTicketHistoryQuery,
  useUpdateTicketMutation,
  useAssignUserMutation,
  useRemoveUserMutation,
  useUpdateTicketStatusMutation,
  useCloseTicketMutation,
  useDeleteTicketMutation,
  useRestoreTicketMutation,
  useGetTicketCommentsQuery,
  useAddTicketCommentMutation,
  useGetTicketAttachmentsQuery,
  useAddTicketAttachmentMutation,
  useExportTicketsQuery,
} = ticketApi;
