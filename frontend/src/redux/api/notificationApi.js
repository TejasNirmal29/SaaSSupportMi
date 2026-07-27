// src/redux/api/notificationApi.js
//
// Unified notification API for ORG_ADMIN and EMPLOYEE.
// The backend resolves which table to hit based on the JWT role.
//
// NOTE: Infinite-scroll pagination is handled in the component via local state,
// NOT via RTK Query merge/serializeQueryArgs. This avoids cache shape corruption
// where merge receives a non-array and breaks .map() calls downstream.

import { baseApi } from "@redux/api/baseApi";

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // ── List ──────────────────────────────────────────────────────────────────
    getNotifications: builder.query({
      query: ({ page = 1, limit = 15, unreadOnly = false } = {}) =>
        `/notifications?page=${page}&limit=${limit}&unreadOnly=${unreadOnly}`,

      // Safe guard: only spread if data is actually an array
      providesTags: (result) =>
        Array.isArray(result?.data)
          ? [
              ...result.data.map(({ id }) => ({ type: "Notifications", id })),
              { type: "Notifications", id: "LIST" },
            ]
          : [{ type: "Notifications", id: "LIST" }],

      // transformResponse guarantees the component always receives a stable shape.
      // This is the fix: if the server ever returns something unexpected,
      // the component gets [] instead of crashing on .map()
      transformResponse: (response) => ({
        data: Array.isArray(response?.data?.data) ? response.data.data : [],
        meta: response?.meta ?? {
          total: 0,
          page: 1,
          limit: 15,
          totalPages: 1,
          hasMore: false,
        },
      }),
    }),

    // ── Unread count (badge) ───────────────────────────────────────────────
    getUnreadCount: builder.query({
      query: () => "/notifications/unread-count",
      providesTags: ["NotificationCount"],
      transformResponse: (response) => ({
        count: typeof response?.data?.count === "number" ? response.data.count : 0,
      }),
    }),

    // ── Mark specific IDs as read ──────────────────────────────────────────
    markAsRead: builder.mutation({
      query: (ids) => ({
        url: "/notifications/read",
        method: "POST",
        body: { ids },
      }),

      // Optimistic: decrement badge immediately, rollback on failure.
      // List state is managed locally in the component to avoid cache shape issues.
      async onQueryStarted(ids, { dispatch, queryFulfilled }) {
        const countPatch = dispatch(
          notificationApi.util.updateQueryData(
            "getUnreadCount",
            undefined,
            (draft) => {
              draft.count = Math.max(0, (draft.count ?? 0) - ids.length);
            },
          ),
        );
        try {
          await queryFulfilled;
        } catch {
          countPatch.undo();
        }
      },

      invalidatesTags: ["NotificationCount"],
    }),

    // ── Mark all as read ──────────────────────────────────────────────────
    markAllAsRead: builder.mutation({
      query: () => ({
        url: "/notifications/read-all",
        method: "POST",
      }),

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        const countPatch = dispatch(
          notificationApi.util.updateQueryData(
            "getUnreadCount",
            undefined,
            (draft) => { draft.count = 0; },
          ),
        );
        try {
          await queryFulfilled;
        } catch {
          countPatch.undo();
        }
      },

      // Invalidate list so next open fetches fresh data from server
      invalidatesTags: ["NotificationCount", { type: "Notifications", id: "LIST" }],
    }),
  }),
});

export const {
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
  useMarkAsReadMutation,
  useMarkAllAsReadMutation,
} = notificationApi;