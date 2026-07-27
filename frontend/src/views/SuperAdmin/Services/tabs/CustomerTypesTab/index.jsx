// src/pages/super-admin/catalog/tabs/CustomerTypesTab.jsx
import { useState, useMemo, useCallback } from "react";
import { Tag, Typography } from "antd";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useListCustomerTypesQuery,
  useDeleteCustomerTypeMutation,
  useCreateCustomerTypeMutation,
  useUpdateCustomerTypeMutation,
} from "@redux/api/serviceApi";

const { Text } = Typography;

// ── Field config for CatalogDrawer ───────────────────────────────────────────
// CatalogDrawer supports: "text" | "number" | "select" | "textarea"
// Switches are not in the renderer, so we use "select" with Yes/No options
// isActive and isDefault are only meaningful on edit — hidden on create via
// the editOnly flag we check before building the fields array.

const BASE_FIELDS = [
  {
    name: "name",
    label: "Customer Type Name",
    type: "text",
    rules: [
      { required: true, message: "Name is required" },
      { min: 2, message: "At least 2 characters" },
      { max: 100, message: "Max 100 characters" },
    ],
    props: { placeholder: "e.g. C-AMC, NOF, FMS" },
  },
  {
    name: "allowsProductCategory",
    label: "Allows Product Category",
    type: "select",
    rules: [{ required: true, message: "Please select an option" }],
    options: [
      { value: true, label: "Yes — show product category multi-select" },
      { value: false, label: "No  — hide product category selection" },
    ],
    props: { placeholder: "Select…" },
  },
];

// isActive only makes sense when editing an existing record
const EDIT_ONLY_FIELDS = [
  {
    name: "isActive",
    label: "Status",
    type: "select",
    rules: [{ required: true, message: "Please select a status" }],
    options: [
      { value: true, label: "Active" },
      { value: false, label: "Inactive" },
    ],
  },
];

export default function CustomerTypesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // ── Data ─────────────────────────────────────────────────────────────────
  const { data: res, isFetching } = useListCustomerTypesQuery({
    ...(search ? { search } : {}),
    page,
    limit,
  });

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handlePageChange = useCallback((newPage, newLimit) => {
    setPage(newPage);
    setLimit(newLimit);
  }, []);

  const handleSearch = useCallback((val) => {
    setSearch(val);
    setPage(1);
  }, []);

  const handleEdit = useCallback((record) => {
    setEditRecord(record);
  }, []);

  const handleAdd = useCallback(() => {
    setEditRecord(null);
    setDrawerOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setDrawerOpen(false);
    setEditRecord(null);
  }, []);

  // ── Columns ───────────────────────────────────────────────────────────────
  const columns = useMemo(
    () => [
      {
        title: "Name",
        dataIndex: "name",
        key: "name",
        render: (name) => <Text strong>{name}</Text>,
      },
      {
        title: "Allows Product Category",
        dataIndex: "allowsProductCategory",
        key: "allowsProductCategory",
        align: "center",
        width: 200,
        render: (val) =>
          val ? <Tag color="blue">Yes</Tag> : <Tag color="default">No</Tag>,
      },
      {
        title: "System",
        dataIndex: "isSystem",
        key: "isSystem",
        align: "center",
        width: 100,
        render: (val) => (val ? <Tag color="purple">System</Tag> : null),
      },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "isActive",
        align: "center",
        width: 100,
        render: (val) =>
          val ? (
            <Tag color="green">Active</Tag>
          ) : (
            <Tag color="red">Inactive</Tag>
          ),
      },
    ],
    [],
  );

  // ── Fields for drawer (add vs edit) ──────────────────────────────────────
  // CatalogDrawer syncs editRecord fields by name, so we add isActive only
  // in edit mode so the form doesn't show a Status field on create.
  const drawerFields = editRecord
    ? [...BASE_FIELDS, ...EDIT_ONLY_FIELDS]
    : BASE_FIELDS;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <CatalogTable
        data={res?.data?.data ?? []}
        meta={res?.data?.meta}
        isLoading={isFetching}
        columns={columns}
        useDeleteMutation={useDeleteCustomerTypeMutation}
        onSearch={handleSearch}
        onPageChange={handlePageChange}
        onAdd={handleAdd}
        onEdit={handleEdit}
        addLabel="Add Customer Type"
        searchPlaceholder="Search customer types…"
      />

      <CatalogDrawer
        open={drawerOpen || !!editRecord}
        onClose={handleClose}
        editRecord={editRecord}
        title="Customer Type"
        fields={drawerFields}
        useCreateMutation={useCreateCustomerTypeMutation}
        useUpdateMutation={useUpdateCustomerTypeMutation}
      />
    </>
  );
}
