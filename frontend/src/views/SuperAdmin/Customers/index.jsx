// src/pages/super-admin/customers/CustomerList.jsx
import { useState, useCallback } from "react";
import { Button, Flex, Input, Space, Popconfirm, Tag, Typography, Tooltip } from "antd";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  EnvironmentOutlined,
  ClearOutlined,
  PhoneOutlined,
  UserOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useDebounce } from "use-debounce";
import { useSelector } from "react-redux";

import ListPageLayout from "@components/ui/ListPageLayout";
import DataTable from "@components/DataTable";
import ExportButton from "./ExportButton";
import CustomerImportModal from "./CustomerImportModal";
import { hasPermission, P } from "@helpers/permissions";
import {
  useListCustomersQuery,
  useDeleteCustomerMutation,
} from "@redux/api/customerApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { useSearchAction } from "@hooks/useSearchAction";

const { Text } = Typography;
const PRIMARY_COLOR = "#701a40";

export default function CustomerList() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const { user } = useSelector((state) => state.auth);
  const isAdmin = user?.role === "ORG_ADMIN";
  const canImport = isAdmin && hasPermission(user, P.CONTACTS_WRITE);

  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 500);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [importOpen, setImportOpen] = useState(false);
  useSearchAction("import", canImport, () => setImportOpen(true));

  const { data: response, isLoading, isFetching, isError, error, refetch } =
    useListCustomersQuery({
      page,
      limit,
      ...(debouncedSearch && { search: debouncedSearch }),
    });

  const [deleteCustomer, { isLoading: isDeleting }] =
    useDeleteCustomerMutation();

  const handleReset = () => {
    setSearch("");
    setPage(1);
  };

  const handleDelete = useCallback(
    async (id) => {
      try {
        await deleteCustomer(id).unwrap();
        notify("success", {
          message: "Deleted",
          description: "Customer removed.",
        });
      } catch (err) {
        notify("error", {
          message: "Error",
          description: Helpers.errorHandler(err),
        });
      }
    },
    [deleteCustomer, notify],
  );

  const columns = [
    {
      title: "ID",
      dataIndex: "customerId",
      width: 110,
      render: (val) => (
        <Text
          code
          copyable={{ tooltips: false }}
          style={{ fontSize: 10, whiteSpace: "nowrap" }}
        >
          {val}
        </Text>
      ),
    },
    {
      title: "Company",
      dataIndex: "companyName",
      width: 220,
      render: (name) => (
        <Text
          strong
          ellipsis={{ tooltip: name }}
          style={{ color: PRIMARY_COLOR, fontSize: 13, maxWidth: 200 }}
        >
          {name}
        </Text>
      ),
    },
    {
      title: "Point of Contact",
      width: 190,
      render: (_, row) => (
        <Flex vertical gap={2}>
          <Flex align="center" gap={5}>
            <UserOutlined style={{ color: PRIMARY_COLOR, fontSize: 11 }} />
            <Text strong ellipsis style={{ fontSize: 12, maxWidth: 160 }}>
              {row.pocName || "—"}
            </Text>
          </Flex>
          {row.pocPhone && (
            <Flex align="center" gap={5}>
              <PhoneOutlined style={{ color: "#888", fontSize: 11 }} />
              <Text type="secondary" style={{ fontSize: 11 }}>
                {row.pocPhone}
              </Text>
            </Flex>
          )}
        </Flex>
      ),
    },
    {
      title: "Location",
      width: 180,
      render: (_, row) => (
        <Flex vertical gap={2}>
          <Flex align="center" gap={4}>
            <EnvironmentOutlined
              style={{ color: PRIMARY_COLOR, fontSize: 11 }}
            />
            <Text strong style={{ fontSize: 12 }}>
              {row.city || "—"}
            </Text>
          </Flex>
          <Tooltip title={row.address}>
            <Text
              type="secondary"
              ellipsis
              style={{ fontSize: 11, maxWidth: 160, cursor: "default" }}
            >
              {row.address || "—"}
            </Text>
          </Tooltip>
        </Flex>
      ),
    },
    {
      title: "Status",
      dataIndex: "isActive",
      width: 95,
      align: "center",
      render: (active) => (
        <Tag
          color={active ? "success" : "default"}
          style={{ borderRadius: 10, fontSize: 11, margin: 0 }}
        >
          {active ? "Active" : "Disabled"}
        </Tag>
      ),
    },
    {
      title: "",
      key: "action",
      align: "right",
      width: 70,
      render: (_, row) => (
        <Space size={2}>
          <Tooltip title="Edit">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined style={{ color: PRIMARY_COLOR }} />}
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/super-admin/customers/edit/${row.id}`);
              }}
            />
          </Tooltip>
          {isAdmin && (
            <Popconfirm
              title="Delete customer?"
              description="Cannot delete while open tickets are linked."
              onConfirm={(e) => {
                e?.stopPropagation();
                handleDelete(row.id);
              }}
              onCancel={(e) => e?.stopPropagation()}
              okButtonProps={{ danger: true, loading: isDeleting }}
            >
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={(e) => e.stopPropagation()}
              />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <ListPageLayout
      title="Customers"
      subtitle="Companies and people linked to external tickets"
      backPath="/super-admin/home"
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={refetch}
      errorTitle="Failed to load customers"
      extra={
        <Button
          type="primary"
          icon={<PlusOutlined />}
          style={{ background: PRIMARY_COLOR }}
          onClick={() => navigate("/super-admin/customers/create")}
        >
          Add New Customer
        </Button>
      }
      filters={
        <>
          <Input
            placeholder="Search by company, POC, phone or email…"
            prefix={<SearchOutlined />}
            style={{ width: 280 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            allowClear
          />
          {search && (
            <Button icon={<ClearOutlined />} onClick={handleReset} type="link">
              Reset
            </Button>
          )}
          {canImport && (
            <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
              Import Customers
            </Button>
          )}
          <ExportButton filters={{ search: debouncedSearch || undefined }} />
        </>
      }
    >
      {canImport && <CustomerImportModal open={importOpen} onClose={() => setImportOpen(false)} />}
      <DataTable
        dataSource={response?.data?.data ?? []}
        columns={columns}
        meta={response?.data?.meta}
        loading={isFetching && !isLoading}
        rowKey="id"
        scroll={{ x: 900 }}
        onChange={(p, l) => {
          setPage(p);
          setLimit(l);
        }}
        onRow={(record) => ({
          onClick: () => navigate(`/super-admin/customers/${record.id}`),
          style: { cursor: "pointer" },
        })}
      />
    </ListPageLayout>
  );
}
