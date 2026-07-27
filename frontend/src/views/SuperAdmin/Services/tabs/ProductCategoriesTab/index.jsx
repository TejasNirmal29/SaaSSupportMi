// src/pages/super-admin/catalog/tabs/ProductCategoriesTab.jsx
import { useState, useMemo, useCallback } from "react";
import { Tag, Space, Typography } from "antd";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useListProductCategoriesQuery,
  useDeleteProductCategoryMutation,
  useCreateProductCategoryMutation,
  useUpdateProductCategoryMutation,
} from "@redux/api/serviceApi";

const { Text } = Typography;

const FIELDS = [
  {
    name: "name",
    label: "Category Name",
    rules: [
      { required: true, message: "Name is required" },
      { min: 2, message: "At least 2 characters" },
      { max: 100, message: "Max 100 characters" },
    ],
    props: { placeholder: "e.g., Air Conditioning" },
  },
  {
    name: "sortOrder",
    label: "Display Order",
    type: "number",
    tooltip: "Lower number = appears first",
    props: { placeholder: "0" },
  },
];

export default function ProductCategoriesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // ✅ Query lives in the tab — hook always called at top level
  const { data: res, isFetching } = useListProductCategoriesQuery({
    search,
    page,
    limit,
  });

  const handlePageChange = useCallback((newPage, newLimit) => {
    setPage(newPage);
    setLimit(newLimit);
  }, []);

  const handleSearch = useCallback((val) => {
    setSearch(val);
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
        title: "Name",
        dataIndex: "name",
        key: "name",
        render: (name) => (
          <Space>
            <Text strong>{name}</Text>
          </Space>
        ),
      },
    ],
    [],
  );

  return (
    <>
      <CatalogTable
        data={res?.data?.data}
        meta={res?.data?.meta}
        isLoading={isFetching}
        onSearch={handleSearch}
        onPageChange={handlePageChange}
        useDeleteMutation={useDeleteProductCategoryMutation}
        columns={columns}
        addLabel="Add Category"
        searchPlaceholder="Search categories..."
        onAdd={() => {
          setEditRecord(null);
          setDrawerOpen(true);
        }}
        onEdit={(row) => {
          setEditRecord(row);
          setDrawerOpen(true);
        }}
      />

      <CatalogDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        editRecord={editRecord}
        title="Product Category"
        fields={FIELDS}
        useCreateMutation={useCreateProductCategoryMutation}
        useUpdateMutation={useUpdateProductCategoryMutation}
      />
    </>
  );
}
