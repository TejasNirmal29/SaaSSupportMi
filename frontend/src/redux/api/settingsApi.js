import { baseApi } from "./baseApi";

export const settingsApi = baseApi.injectEndpoints({
  endpoints: builder => ({
    getSupportVideos: builder.query({ query: () => "/support/videos" }),
    getSupportContact: builder.query({ query: () => "/support/contact" }),
    logoutAllDevices: builder.mutation({ query: body => ({ url: "/auth/security/logout-all", method: "POST", body }) }),
    getSupportResources: builder.query({ query: () => "/support/resources" }),
    submitSupportRequest: builder.mutation({ query: body => ({ url: "/support/submissions", method: "POST", body }) }),
    getSecurityStatus: builder.query({ query: () => "/auth/security" }),
    getDeviceSessions: builder.query({ query: () => "/auth/security/sessions" }),
    updateMfa: builder.mutation({ query: body => ({ url: "/auth/security/mfa", method: "POST", body }) }),
    revokeDeviceSession: builder.mutation({ query: id => ({ url: "/auth/security/sessions/" + id, method: "DELETE" }) }),
    getSupportAdminResources: builder.query({ query: () => "/support/admin/resources" }),
    getSupportSubmissions: builder.query({ query: () => "/support/admin/submissions" }),
    saveSupportResource: builder.mutation({ query: ({ id, ...body }) => ({ url: "/support/admin/resources" + (id ? "/" + id : ""), method: id ? "PUT" : "POST", body }) }),
    deleteSupportResource: builder.mutation({ query: id => ({ url: "/support/admin/resources/" + id, method: "DELETE" }) }),
    updateSupportSubmission: builder.mutation({ query: ({ id, status }) => ({ url: "/support/admin/submissions/" + id, method: "PATCH", body: { status } }) }),
  }),
});
export const {
  useGetSupportVideosQuery, useGetSupportContactQuery, useGetSupportResourcesQuery, useGetSecurityStatusQuery, useGetDeviceSessionsQuery,
  useLazyGetSupportVideosQuery, useLazyGetSupportContactQuery, useLogoutAllDevicesMutation,
  useLazyGetSupportResourcesQuery, useLazyGetSecurityStatusQuery, useLazyGetDeviceSessionsQuery,
  useSubmitSupportRequestMutation, useUpdateMfaMutation, useRevokeDeviceSessionMutation,
  useLazyGetSupportAdminResourcesQuery, useLazyGetSupportSubmissionsQuery,
  useSaveSupportResourceMutation, useDeleteSupportResourceMutation, useUpdateSupportSubmissionMutation,
} = settingsApi;
