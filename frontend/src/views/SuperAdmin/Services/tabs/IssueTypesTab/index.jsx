import { useState, useMemo, useCallback } from "react";
import { Tag, Typography, Select, Spin } from "antd";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useListIssueTypesQuery,
  useDeleteIssueTypeMutation,
  useCreateIssueTypeMutation,
  useUpdateIssueTypeMutation,
  useGetProductCategoryOptionsQuery,
} from "@redux/api/serviceApi";

const { Text } = Typography;

export default function IssueTypesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [selectedCategoryId, setSelectedCategoryId] = useState(undefined);

  // 1. Fetch product category options
  const { data: categoryRes, isLoading: isCategoriesLoading } =
    useGetProductCategoryOptionsQuery();

  const categories = useMemo(() => categoryRes?.data ?? [], [categoryRes]);

  // 2. Define dynamic fields for the drawer
  const fields = useMemo(
    () => [
      {
        name: "productCategoryId",
        label: "Product Category",
        type: "select",
        rules: [{ required: true, message: "Please select a category" }],
        props: {
          placeholder: "Select a product category",
          // Pass the options directly here
          options: categories.map((c) => ({ label: c.name, value: c.id })),
        },
      },
      {
        name: "name",
        label: "Issue Type Name",
        rules: [
          { required: true, message: "Name is required" },
          { min: 2, message: "At least 2 characters" },
          { max: 100, message: "Max 100 characters" },
        ],
        props: { placeholder: "e.g., Screen Crack" },
      },
      {
        name: "sortOrder",
        label: "Display Order",
        type: "number",
        tooltip: "Lower number = appears first in ticket form",
      },
    ],
    [categories],
  );

  const activeCategoryId = selectedCategoryId ?? categories[0]?.id ?? undefined;

  const { data: res, isFetching } = useListIssueTypesQuery(
    activeCategoryId
      ? { search, page, limit, productCategoryId: activeCategoryId }
      : { search, page, limit },
    { skip: isCategoriesLoading || !activeCategoryId },
  );

  const handlePageChange = useCallback((newPage, newLimit) => {
    setPage(newPage);
    setLimit(newLimit);
  }, []);

  const handleSearch = useCallback((val) => {
    setSearch(val);
    setPage(1);
  }, []);

  const handleCategoryChange = useCallback((val) => {
    setSelectedCategoryId(val);
    setPage(1);
  }, []);

  const columns = useMemo(
    () => [
      {
        title: "Order",
        dataIndex: "sortOrder",
        key: "sortOrder",
        width: 90,
        render: (v) => <Tag color="geekblue">{v ?? 0}</Tag>,
      },
      {
        title: "Issue Type",
        dataIndex: "name",
        key: "name",
        render: (name) => <Text strong>{name}</Text>,
      },
    ],
    [],
  );

  if (isCategoriesLoading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
        <Spin tip="Loading Categories..." />
      </div>
    );
  }

  const categoryFilter = (
    <Select
      style={{ minWidth: 220 }}
      placeholder="Filter by Category"
      value={activeCategoryId}
      onChange={handleCategoryChange}
      options={categories.map((c) => ({ label: c.name, value: c.id }))}
      allowClear={false}
    />
  );

  return (
    <>
      <CatalogTable
        data={res?.data?.data}
        meta={res?.data?.meta}
        isLoading={isFetching}
        onSearch={handleSearch}
        onPageChange={handlePageChange}
        useDeleteMutation={useDeleteIssueTypeMutation}
        columns={columns}
        addLabel="Add Issue Type"
        searchPlaceholder="Search issue types..."
        toolbarExtra={categoryFilter}
        onAdd={() => {
          setEditRecord(null); // Explicitly null for a clean "Create" mode
          setDrawerOpen(true);
        }}
        onEdit={(row) => {
          // Ensure row contains 'id' or '_id' before passing to drawer
          setEditRecord(row);
          setDrawerOpen(true);
        }}
      />

      <CatalogDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        editRecord={editRecord}
        title="Issue Type"
        fields={fields} // Using the memoized dynamic fields
        useCreateMutation={useCreateIssueTypeMutation}
        useUpdateMutation={useUpdateIssueTypeMutation}
      />
    </>
  );
}
