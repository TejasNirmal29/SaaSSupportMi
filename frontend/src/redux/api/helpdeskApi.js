import { baseApi } from "@redux/api/baseApi";

const unwrap = (res) => res?.data ?? res;

export const helpdeskApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getHelpdeskStats: builder.query({
      query: () => ({ url: "/helpdesk/stats", method: "GET" }),
      transformResponse: unwrap,
      providesTags: ["Helpdesk"],
    }),
    getTicketSettings: builder.query({
      query: () => ({ url: "/helpdesk/settings/tickets", method: "GET" }),
      transformResponse: unwrap,
      providesTags: ["HelpdeskSettings"],
    }),
    updateTicketSettings: builder.mutation({
      query: (body) => ({
        url: "/helpdesk/settings/tickets",
        method: "PATCH",
        body,
      }),
      transformResponse: unwrap,
      invalidatesTags: ["HelpdeskSettings", "Helpdesk", "ReportCapabilities"],
    }),
    listSavedViews: builder.query({
      query: () => ({ url: "/helpdesk/saved-views", method: "GET" }),
      transformResponse: unwrap,
      providesTags: ["HelpdeskViews"],
    }),
    createSavedView: builder.mutation({
      query: (body) => ({
        url: "/helpdesk/saved-views",
        method: "POST",
        body,
      }),
      invalidatesTags: ["HelpdeskViews"],
    }),
    deleteSavedView: builder.mutation({
      query: (id) => ({
        url: `/helpdesk/saved-views/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["HelpdeskViews"],
    }),
    updateSavedView: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/helpdesk/saved-views/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["HelpdeskViews"],
    }),
    listCannedResponses: builder.query({
      query: () => ({ url: "/helpdesk/canned-responses", method: "GET" }),
      transformResponse: unwrap,
      providesTags: ["CannedResponses"],
    }),
    createCannedResponse: builder.mutation({
      query: (body) => ({
        url: "/helpdesk/canned-responses",
        method: "POST",
        body,
      }),
      invalidatesTags: ["CannedResponses"],
    }),
    deleteCannedResponse: builder.mutation({
      query: (id) => ({
        url: `/helpdesk/canned-responses/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["CannedResponses"],
    }),
    updateCannedResponse: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/helpdesk/canned-responses/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["CannedResponses"],
    }),
  }),
});

export const {
  useGetHelpdeskStatsQuery,
  useGetTicketSettingsQuery,
  useUpdateTicketSettingsMutation,
  useListSavedViewsQuery,
  useCreateSavedViewMutation,
  useUpdateSavedViewMutation,
  useDeleteSavedViewMutation,
  useListCannedResponsesQuery,
  useCreateCannedResponseMutation,
  useUpdateCannedResponseMutation,
  useDeleteCannedResponseMutation,
} = helpdeskApi;
