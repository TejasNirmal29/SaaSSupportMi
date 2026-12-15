import { baseApi } from "@redux/api/baseApi";

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getNotifications: builder.query({
      query: ({ page = 1, limit = 15, filter = "all" } = {}) => ({
        url: "/notifications", params: { page, limit, filter },
      }),
      transformResponse: (response) => ({
        data: Array.isArray(response?.data?.data) ? response.data.data : [],
        meta: response?.data?.meta ?? { page: 1, total: 0, hasMore: false },
      }),
      providesTags: ["Notifications"],
    }),
    getUnreadCount: builder.query({
      query: () => "/notifications/unread-count",
      transformResponse: (response) => ({ count: Number(response?.data?.count) || 0 }),
      providesTags: ["NotificationCount"],
    }),
    markAsRead: builder.mutation({
      query: (ids) => ({ url: "/notifications/read", method: "POST", body: { ids } }),
      invalidatesTags: ["Notifications", "NotificationCount"],
    }),
    markAllAsRead: builder.mutation({
      query: () => ({ url: "/notifications/read-all", method: "POST" }),
      invalidatesTags: ["Notifications", "NotificationCount"],
    }),
  }),
});
export const { useGetNotificationsQuery, useGetUnreadCountQuery,
  useMarkAsReadMutation, useMarkAllAsReadMutation } = notificationApi;
