import { baseApi } from "@redux/api/baseApi";

export const publicApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    trackTicket: builder.query({
      query: ({ publicId, orgSlug, ticketNo }) => ({
        url: "/public/tickets/track",
        params: publicId ? { publicId } : { orgSlug, ticketNo },
      }),
    }),
    getPublicPlans: builder.query({ query: () => ({ url: "/public/plans" }) }),
    startPublicSignup: builder.mutation({
      query: (body) => ({ url: "/public/signup/checkout", method: "POST", body }),
    }),
    submitEnterpriseQuote: builder.mutation({
      query: (body) => ({ url: "/public/signup/enterprise-quote", method: "POST", body }),
    }),
    verifyPublicSignup: builder.mutation({
      query: (body) => ({ url: "/public/signup/verify", method: "POST", body }),
    }),
  }),
});

export const {
  useLazyTrackTicketQuery,
  useGetPublicPlansQuery,
  useStartPublicSignupMutation,
  useVerifyPublicSignupMutation,
  useSubmitEnterpriseQuoteMutation,
} = publicApi;
