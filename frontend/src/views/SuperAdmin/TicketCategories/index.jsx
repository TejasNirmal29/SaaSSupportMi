import { useCallback, useMemo, useState } from "react";
import { Tag, Typography } from "antd";
import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import CatalogTable from "@views/SuperAdmin/Services/components/CatalogTable";
import CatalogDrawer from "@views/SuperAdmin/Services/components/CatalogDrawer";
import {
  useCreateTicketCategoryMutation,
  useDeleteTicketCategoryMutation,
  useListTicketCategoriesQuery,
  useUpdateTicketCategoryMutation,
} from "@redux/api/serviceApi";
import { hasPermission, P } from "@helpers/permissions";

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
    props: { placeholder: "e.g., Hardware Support" },
  },
  {
    name: "sortOrder",
    label: "Display Order",
    type: "number",
    tooltip: "Lower number appears first in ticket category selectors.",
    props: { min: 0, placeholder: "0" },
  },
];

export default function TicketCategoriesPage() {
  const user = useSelector((state) => state.auth?.user ?? state.AUTH?.user);
  const canWrite = hasPermission(user, P.CATALOG_WRITE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [search, setSearch] = useState(undefined);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const { data: response, isFetching } = useListTicketCategoriesQuery({
    search,
    page,
    limit,
  });

  const handlePageChange = useCallback((nextPage, nextLimit) => {
    setPage(nextPage);
    setLimit(nextLimit);
  }, []);

  const handleSearch = useCallback((value) => {
    setSearch(value);
    setPage(1);
  }, []);

  const columns = useMemo(
    () => [
      {
        title: "Order",
        dataIndex: "sortOrder",
        key: "sortOrder",
        width: 90,
        render: (value) => <Tag color="geekblue">{value ?? 0}</Tag>,
      },
      {
        title: "Category Name",
        dataIndex: "name",
        key: "name",
        render: (name) => <Text strong>{name}</Text>,
      },
      {
        title: "Default",
        dataIndex: "isDefault",
        key: "isDefault",
        width: 120,
        render: (isDefault) =>
          isDefault ? (
            <Tag color="blue">Default</Tag>
          ) : (
            <Text type="secondary">—</Text>
          ),
      },
    ],
    [],
  );

  return (
    <AppLayout>
      <PageShell
        title="Ticket Categories"
        subtitle="Manage categories used by tickets and canned responses. Default categories cannot be renamed or removed; categories in use by tickets or canned responses are protected."
        backPath="/super-admin/settings"
      >
        <CatalogTable
          data={response?.data?.data}
          meta={response?.data?.meta}
          isLoading={isFetching}
          onSearch={handleSearch}
          onPageChange={handlePageChange}
          useDeleteMutation={useDeleteTicketCategoryMutation}
          columns={columns}
          addLabel="Add Ticket Category"
          searchPlaceholder="Search ticket categories..."
          canWrite={canWrite}
          onAdd={() => {
            setEditRecord(null);
            setDrawerOpen(true);
          }}
          onEdit={(record) => {
            setEditRecord(record);
            setDrawerOpen(true);
          }}
        />
        <CatalogDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          editRecord={editRecord}
          title="Ticket Category"
          fields={FIELDS}
          useCreateMutation={useCreateTicketCategoryMutation}
          useUpdateMutation={useUpdateTicketCategoryMutation}
        />
      </PageShell>
    </AppLayout>
  );
}
