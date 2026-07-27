import { baseApi } from "@redux/api/baseApi";

export const publicApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    trackTicket: builder.query({
      query: ({ orgSlug, ticketNo }) => ({
        url: "/public/tickets/track",
        params: { orgSlug, ticketNo },
      }),
    }),
  }),
});

export const { useLazyTrackTicketQuery } = publicApi;
