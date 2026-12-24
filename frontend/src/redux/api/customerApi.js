// src/redux/api/customerApi.js
import { baseApi } from "@redux/api/baseApi";

export const customerApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // ── List / Search ─────────────────────────────────────────────────────────
    listCustomers: builder.query({
      query: (params) => ({ url: "/customers", method: "GET", params }),
      providesTags: ["Customers"],
    }),

    searchCustomers: builder.query({
      query: (params) => ({ url: "/customers/search", method: "GET", params }),
      providesTags: ["Customers"],
    }),

    searchCustomersLite: builder.query({
      query: (params) => ({
        url: "/customers/search-lite",
        method: "GET",
        params,
      }),
      providesTags: ["Customers"],
    }),

    getCustomerOptions: builder.query({
      query: () => ({ url: "/customers/options", method: "GET" }),
      providesTags: ["Customers"],
    }),

    // ── Single record ─────────────────────────────────────────────────────────
    getCustomer: builder.query({
      query: (id) => `/customers/${id}`,
      providesTags: (result, error, id) => [{ type: "Customers", id }],
    }),

    // ── Write ─────────────────────────────────────────────────────────────────
    createCustomer: builder.mutation({
      query: (body) => ({
        url: "/customers",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Customers"],
    }),

    // Minimal-field create used inline from ticket creation (channel=EXTERNAL)
    createCustomerQuick: builder.mutation({
      query: (body) => ({
        url: "/customers/quick",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Customers"],
    }),

    updateCustomer: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/customers/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        "Customers",
        { type: "Customers", id },
      ],
    }),

    // Accepts either a plain customer id or { id, reason }
    deleteCustomer: builder.mutation({
      query: (arg) => {
        const { id, reason } =
          typeof arg === "string" ? { id: arg } : (arg ?? {});
        return {
          url: `/customers/${id}`,
          method: "DELETE",
          // DELETE route validates an optional reason object. Always send an
          // object so Express does not leave req.body undefined on this call.
          body: reason ? { reason } : {},
        };
      },
      invalidatesTags: ["Customers"],
    }),

    restoreCustomer: builder.mutation({
      query: (id) => ({ url: `/customers/${id}/restore`, method: "POST" }),
      invalidatesTags: ["Customers"],
    }),

    // ── Export ────────────────────────────────────────────────────────────────
    // GET /customers/export/excel | csv | pdf
    exportCustomers: builder.query({
      query: ({ format, ...params }) => ({
        url: `/customers/export/${format}`,
        method: "GET",
        params,
        responseType: "blob",
      }),
    }),

    previewCustomerImport: builder.mutation({
      query: (formData) => ({ url: "/customers/import/preview", method: "POST", body: formData }),
    }),
    validateCustomerImport: builder.mutation({
      query: (body) => ({ url: "/customers/import/validate", method: "POST", body }),
    }),
    importCustomers: builder.mutation({
      query: (body) => ({ url: "/customers/import", method: "POST", body }),
      invalidatesTags: ["Customers"],
    }),
  }),
});

export const {
  useListCustomersQuery,
  useSearchCustomersQuery,
  useSearchCustomersLiteQuery,
  useGetCustomerOptionsQuery,
  useGetCustomerQuery,
  useCreateCustomerMutation,
  useCreateCustomerQuickMutation,
  useUpdateCustomerMutation,
  useDeleteCustomerMutation,
  useRestoreCustomerMutation,
  usePreviewCustomerImportMutation,
  useValidateCustomerImportMutation,
  useImportCustomersMutation,
} = customerApi;
