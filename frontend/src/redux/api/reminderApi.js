import { baseApi } from "@redux/api/baseApi";

export const reminderApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Fetches the list of reminders with search and pagination
    getReminders: builder.query({
      query: (params) => ({
        url: "/reminders",
        method: "GET",
        params, // page, limit, search
      }),
      providesTags: () => [{ type: "Reminders", id: "LIST" }],
    }),
  }),
});

export const { useGetRemindersQuery } = reminderApi;
