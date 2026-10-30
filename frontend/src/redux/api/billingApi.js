import { baseApi } from "@redux/api/baseApi";

export const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getBilling: builder.query({ query: () => ({ url: "/orgPlan/billing" }), providesTags: ["OrgBilling"] }),
    getBillingPlans: builder.query({ query: () => ({ url: "/orgPlan/billing/plans" }) }),
    startBillingCheckout: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/checkout", method: "POST", body }),
      invalidatesTags: ["OrgBilling"],
    }),
    verifyBillingCheckout: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/verify", method: "POST", body }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User"],
    }),
    verifyBillingPaymentMethod: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/payment-method/verify", method: "POST", body }),
      invalidatesTags: ["OrgBilling"],
    }),
    cancelBilling: builder.mutation({
      query: () => ({ url: "/orgPlan/billing/cancel", method: "POST", body: {} }),
      invalidatesTags: ["OrgBilling"],
    }),
    renewBilling: builder.mutation({
      query: () => ({ url: "/orgPlan/billing/renew", method: "POST", body: {} }),
      invalidatesTags: ["OrgBilling", "OrgPlan"],
    }),
    changeBillingPlan: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/plan-change", method: "POST", body }),
      invalidatesTags: ["OrgBilling"],
    }),
    verifyBillingOperation: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/operation/verify", method: "POST", body }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User"],
    }),
    verifyPlanChangePayment: builder.mutation({
      query: (body) => ({ url: "/orgPlan/billing/plan-change/payment/verify", method: "POST", body }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User"],
    }),
    cancelScheduledBillingPlan: builder.mutation({
      query: () => ({ url: "/orgPlan/billing/plan-change/cancel", method: "POST", body: {} }),
      invalidatesTags: ["OrgBilling", "OrgPlan"],
    }),
  }),
});

export const {
  useGetBillingQuery,
  useGetBillingPlansQuery,
  useStartBillingCheckoutMutation,
  useVerifyBillingCheckoutMutation,
  useVerifyBillingPaymentMethodMutation,
  useCancelBillingMutation,
  useRenewBillingMutation,
  useChangeBillingPlanMutation,
  useVerifyBillingOperationMutation,
  useVerifyPlanChangePaymentMutation,
  useCancelScheduledBillingPlanMutation,
} = billingApi;
