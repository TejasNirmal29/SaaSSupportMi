// src/pages/super-admin/catalog/tabs/JobTypesTab.jsx
import { useState, useMemo, useCallback } from "react";
import { Tag, Space, Typography } from "antd";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useListJobTypesQuery,
  useDeleteJobTypeMutation,
  useCreateJobTypeMutation,
  useUpdateJobTypeMutation,
} from "@redux/api/serviceApi";

const { Text } = Typography;

const FIELDS = [
  {
    name: "name",
    label: "Job Type Name",
    rules: [
      { required: true, message: "Name is required" },
      { min: 2, message: "At least 2 characters" },
      { max: 100, message: "Max 100 characters" },
    ],
    props: { placeholder: "e.g., On-site Repair" },
  },
  {
    name: "sortOrder",
    label: "Display Order",
    type: "number",
    tooltip: "Lower number = appears first in ticket form",
  },
];

export default function JobTypesTab() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // ✅ Hook at top level
  const { data: res, isFetching } = useListJobTypesQuery({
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
        title: "Job Type",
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
        useDeleteMutation={useDeleteJobTypeMutation}
        columns={columns}
        addLabel="Add Job Type"
        searchPlaceholder="Search job types..."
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
        title="Job Type"
        fields={FIELDS}
        useCreateMutation={useCreateJobTypeMutation}
        useUpdateMutation={useUpdateJobTypeMutation}
      />
    </>
  );
}
