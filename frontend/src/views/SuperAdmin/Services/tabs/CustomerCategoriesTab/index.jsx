// src/pages/super-admin/catalog/tabs/CustomerCategoriesTab.jsx
import { useState, useMemo, useCallback } from "react";
import { Space, Typography } from "antd";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useListCustomerCategoriesQuery,
  useDeleteCustomerCategoryMutation,
  useCreateCustomerCategoryMutation,
  useUpdateCustomerCategoryMutation,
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
    props: { placeholder: "e.g., Corporate" },
  },
];

export default function CustomerCategoriesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  //  Hook at top level
  const { data: res, isFetching } = useListCustomerCategoriesQuery({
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
        title: "Category Name",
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
        useDeleteMutation={useDeleteCustomerCategoryMutation}
        columns={columns}
        addLabel="Add Customer Category"
        searchPlaceholder="Search customer categories..."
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
        title="Customer Category"
        fields={FIELDS}
        useCreateMutation={useCreateCustomerCategoryMutation}
        useUpdateMutation={useUpdateCustomerCategoryMutation}
      />
    </>
  );
}
