import { baseApi } from "@redux/api/baseApi";

export const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getBillingWelcome: builder.query({
      query: () => ({ url: "/orgPlan/billing/welcome" }),
    }),
    dismissBillingWelcome: builder.mutation({
      query: () => ({ url: "/orgPlan/billing/welcome/dismiss", method: "POST", body: {} }),
    }),
    getBilling: builder.query({
      query: () => ({ url: "/orgPlan/billing" }),
      providesTags: ["OrgBilling"],
    }),
    getBillingPlans: builder.query({
      query: () => ({ url: "/orgPlan/billing/plans" }),
    }),
    getEnterpriseOffers: builder.query({
      query: () => ({ url: "/orgPlan/billing/enterprise-offers" }),
      providesTags: ["EnterpriseOffers"],
    }),
    startBillingCheckout: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/checkout",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling"],
    }),
    cancelBillingCheckout: builder.mutation({
      query: () => ({ url: "/orgPlan/billing/checkout/cancel", method: "POST", body: {} }),
      invalidatesTags: ["OrgBilling"],
    }),
    verifyBillingCheckout: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/verify",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User"],
    }),
    verifyBillingPaymentMethod: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/payment-method/verify",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling"],
    }),
    cancelBilling: builder.mutation({
      query: () => ({
        url: "/orgPlan/billing/cancel",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["OrgBilling"],
    }),
    renewBilling: builder.mutation({
      query: () => ({
        url: "/orgPlan/billing/renew",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan"],
    }),
    cancelRenewalBilling: builder.mutation({
      query: () => ({
        url: "/orgPlan/billing/renew/cancel",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan"],
    }),
    changeBillingPlan: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/plan-change",
        method: "POST",
        body,
        timeout: 45000,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "EnterpriseOffers"],
    }),
    verifyBillingOperation: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/operation/verify",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User", "EnterpriseOffers"],
    }),
    verifyPlanChangePayment: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/plan-change/payment/verify",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User", "EnterpriseOffers"],
    }),
    reconcilePlanChange: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/plan-change/reconcile",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User", "EnterpriseOffers"],
    }),
    abortPlanChange: builder.mutation({
      query: (body) => ({
        url: "/orgPlan/billing/plan-change/abort",
        method: "POST",
        body,
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "User", "EnterpriseOffers"],
    }),
    cancelScheduledBillingPlan: builder.mutation({
      query: () => ({
        url: "/orgPlan/billing/plan-change/cancel",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["OrgBilling", "OrgPlan", "EnterpriseOffers"],
    }),
  }),
});

export const {
  useGetBillingWelcomeQuery,
  useDismissBillingWelcomeMutation,
  useGetBillingQuery,
  useGetBillingPlansQuery,
  useGetEnterpriseOffersQuery,
  useStartBillingCheckoutMutation,
  useCancelBillingCheckoutMutation,
  useVerifyBillingCheckoutMutation,
  useVerifyBillingPaymentMethodMutation,
  useCancelBillingMutation,
  useRenewBillingMutation,
  useCancelRenewalBillingMutation,
  useChangeBillingPlanMutation,
  useVerifyBillingOperationMutation,
  useVerifyPlanChangePaymentMutation,
  useReconcilePlanChangeMutation,
  useAbortPlanChangeMutation,
  useCancelScheduledBillingPlanMutation,
} = billingApi;
