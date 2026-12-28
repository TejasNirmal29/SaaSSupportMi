import { useState, useMemo, useCallback } from "react";
import {
  Input,
  Button,
  Flex,
  Typography,
  Tag,
  Popconfirm,
  Tooltip,
} from "antd";
import {
  SearchOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useDebounce } from "use-debounce";

import ListPageLayout from "@components/ui/ListPageLayout";
import DataTable from "@components/DataTable";
import AgentsExportButton from "./ExportButton";
import ImportUsersModal from "./ImportUsersModal";
import {
  useListAgentsQuery,
  useDeleteAgentMutation,
} from "@redux/api/agentApi";
import { useNotifier } from "@components/NotificationProvider";
import Helper from "@helpers/common.js";
import Constants from "@constants";
import { useSelector } from "react-redux";
import { hasPermission, P } from "@helpers/permissions";
import { useSearchAction } from "@hooks/useSearchAction";

const { Text } = Typography;

const THEME = {
  primary: "#701a40",
  danger: "#ff4d4f",
  borderRadius: 12,
  innerRadius: 8,
};

const AgentList = () => {
  const navigate = useNavigate();
  const notify = useNotifier();
  const currentUser = useSelector((state) => state.auth.user);
  const canImport = hasPermission(currentUser, P.AGENTS_WRITE);

  // State
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 600);
  const [pagination, setPagination] = useState({ page: 1, limit: 10 });
  const [importOpen, setImportOpen] = useState(false);
  useSearchAction("import", canImport, () => setImportOpen(true));

  // API Hooks
  const { data: response, isLoading, isFetching, isError, error, refetch } =
    useListAgentsQuery({
    search: debouncedSearch || undefined,
    page: pagination.page,
    limit: pagination.limit,
  });

  const [deleteAgent] = useDeleteAgentMutation();

  // Handlers
  const handleDelete = useCallback(
    async (id) => {
      try {
        await deleteAgent(id).unwrap();
        notify("success", {
          message: "User Deleted",
          description: "The user record has been removed successfully.",
        });
      } catch (error) {
        notify("error", {
          message: "Delete Failed",
          description: Helper.errorHandler(error),
        });
      }
    },
    [deleteAgent, notify],
  );

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  // Column Definitions
  const columns = useMemo(
    () => [
      {
        title: "Employee ID",
        dataIndex: "employeeId",
        key: "employeeId",
        fixed: "left",
        width: 100,
        render: (_, row) => (<>
          <Text strong>{row.employeeId ?? row.techId}</Text><br/>
          <Text type={row.branch?.name ? undefined : "secondary"}>{row.branch?.name ?? "—"}</Text></>
        ),
      },
      {
        title: "Name",
        dataIndex: "fullName",
        key: "fullName",
        width: 180,
        render: (name) => <Text style={{ fontSize: "13px" }}>{name}</Text>,
      },
      {
        title: "Role",
        dataIndex: ["orgRole", "name"],
        key: "orgRole",
        width: 160,
        render: (_, row) =>
          row.orgRole?.name ? (
            <Tag color="blue" style={{ borderRadius: 4 }}>
              {row.orgRole.name}
            </Tag>
          ) : (
            <Text type="secondary">—</Text>
          ),
      },
      {
        title: "Email",
        dataIndex: "email",
        key: "email",
        width: 200,
        responsive: ["lg"],
        render: (email) => (
          <Text style={{ fontSize: "13px" }} type="secondary">
            {email}
          </Text>
        ),
      },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "status",
        width: 100,
        align: "center",
        render: (active) => (
          <Tag color={active ? "green" : "red"} style={{ borderRadius: 4 }}>
            {active ? "ACTIVE" : "INACTIVE"}
          </Tag>
        ),
      },
      {
        title: "Actions",
        key: "actions",
        fixed: "right",
        width: 100,
        align: "center",
        render: (_, row) => (
          <Flex gap={16} justify="center">
            <Tooltip title="Edit">
              <EditOutlined
                style={{
                  color: THEME.primary,
                  cursor: "pointer",
                  fontSize: 16,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`${Constants.Paths.ADMIN_AGENTS}/edit/${row.id}`);
                }}
              />
            </Tooltip>

            <Popconfirm
              title="Delete user"
              description="Are you sure you want to delete this user permanently?"
              onConfirm={() => handleDelete(row.id)}
              onCancel={(e) => e.stopPropagation()}
              okText="Yes, Delete"
              cancelText="No"
              okButtonProps={{ danger: true }}
            >
              <Tooltip title="Delete">
                <DeleteOutlined
                  style={{
                    color: THEME.danger,
                    cursor: "pointer",
                    fontSize: 16,
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              </Tooltip>
            </Popconfirm>
          </Flex>
        ),
      },
    ],
    [navigate, handleDelete],
  );

  return (
    <ListPageLayout
      title="Users"
      subtitle="Assign roles to control what each user can access in the portal"
      backPath="/super-admin/home"
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={refetch}
      errorTitle="Failed to load users"
      extra={
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => navigate(`${Constants.Paths.ADMIN_AGENTS}/create`)}
          style={{
            background: THEME.primary,
            borderRadius: THEME.innerRadius,
            height: 34,
            paddingInline: 20,
            border: "none",
          }}
        >
          Add user
        </Button>
      }
      filters={
        <>
          <Input
            placeholder="Search by name, email, phone, employee ID or city"
            prefix={<SearchOutlined style={{ color: "#bfbfbf" }} />}
            style={{ maxWidth: 350, borderRadius: THEME.innerRadius }}
            onChange={handleSearchChange}
            value={search}
            allowClear
          />
          <AgentsExportButton />
          {canImport && <Button onClick={() => setImportOpen(true)}>Import employees</Button>}
        </>
      }
    >
      <DataTable
        dataSource={response?.data?.data || []}
        columns={columns}
        meta={response?.data?.meta}
        loading={isFetching && !isLoading}
        rowKey="id"
        scroll={{ x: 1000 }}
        onChange={(p, l) => setPagination({ page: p, limit: l })}
        onRow={(record) => ({
          onClick: (e) => {
            if (e.defaultPrevented) return;
            navigate(`${Constants.Paths.ADMIN_AGENTS}/${record.id}`);
          },
          style: { cursor: "pointer" },
        })}
      />
      {canImport && <ImportUsersModal open={importOpen} onClose={() => setImportOpen(false)} />}
    </ListPageLayout>
  );
};

export default AgentList;
