import { useCallback, useEffect, useMemo, useState } from "react";
import { Input, Tag } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import ListPageLayout from "@components/ui/ListPageLayout";
import DataTable from "@components/DataTable";
import Services from "@services";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { useListPageState } from "@hooks/useListPageState";
import Constants from "@constants";

export default function DepartmentsPage() {
  const notify = useNotifier();
  const {
    page,
    limit,
    search,
    debouncedSearch,
    onSearchChange,
    onTableChange,
  } = useListPageState();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await Services.listDepartments({
        page,
        limit,
        ...(debouncedSearch && { search: debouncedSearch }),
      });
      setRows(res?.data?.data ?? []);
      setMeta(res?.data?.meta ?? null);
    } catch (err) {
      setError(err);
      notify("error", {
        message: "Failed to load departments",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setLoading(false);
    }
  }, [notify, page, limit, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = useMemo(
    () => [
      { title: "Name", dataIndex: "name", key: "name" },
      {
        title: "Code",
        dataIndex: "code",
        key: "code",
        render: (code) => code || "—",
      },
      {
        title: "Manager",
        key: "manager",
        render: (_, row) => row.manager?.name ?? "—",
      },
      {
        title: "Members",
        key: "members",
        render: (_, row) => row._count?.users ?? 0,
      },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "isActive",
        render: (active) =>
          active === false ? (
            <Tag color="default">Inactive</Tag>
          ) : (
            <Tag color="green">Active</Tag>
          ),
      },
    ],
    [],
  );

  return (
    <ListPageLayout
      title="Departments"
      subtitle="Organization departments and reporting structure"
      backPath={Constants.Paths.ADMIN_SETTINGS}
      roleTag="Org Structure"
      isLoading={loading && rows.length === 0}
      isError={Boolean(error) && rows.length === 0}
      error={error}
      onRetry={load}
      errorTitle="Failed to load departments"
      filters={
        <Input
          allowClear
          placeholder="Search by name or code..."
          prefix={<SearchOutlined />}
          style={{ width: 280, maxWidth: "100%" }}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search departments"
        />
      }
    >
      <DataTable
        rowKey="id"
        columns={columns}
        dataSource={rows}
        meta={meta}
        loading={loading && rows.length > 0}
        onChange={onTableChange}
      />
    </ListPageLayout>
  );
}
