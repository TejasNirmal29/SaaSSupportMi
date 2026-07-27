import { baseApi } from "@redux/api/baseApi";

export const orgPlanApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOrgPlan: builder.query({
      query: () => ({ url: "/orgPlan/" }),
      providesTags: ["OrgPlan"],
    }),
  }),
});

export const { useGetOrgPlanQuery } = orgPlanApi;
