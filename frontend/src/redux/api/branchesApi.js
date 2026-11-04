import { baseApi } from "@redux/api/baseApi";

export const branchesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyBranches: builder.query({
      query: () => "/orgStructure/branches/me",
      transformResponse: (res) => res?.data ?? res,
      providesTags: ["MyBranches"],
    }),
  }),
});

export const { useGetMyBranchesQuery } = branchesApi;
