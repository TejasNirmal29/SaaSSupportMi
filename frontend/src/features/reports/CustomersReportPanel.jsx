import { useMemo, useState } from "react";
import { useDebounce } from "use-debounce";
import dayjs from "dayjs";
import {
  Row,
  Col,
  Card,
  Space,
  Button,
  Typography,
  Flex,
  Spin,
  Tag,
  Input,
} from "antd";
import {
  ArrowLeftOutlined,
  SearchOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  FileTextOutlined,
  PauseCircleOutlined,
} from "@ant-design/icons";
import DataTable from "@components/DataTable";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import EmptyState from "@components/ui/EmptyState";
import ReportsExportButton from "@views/SuperAdmin/ReportsAndPerformance/ExportButton";
import { useGetCustomerReportQuery } from "@redux/api/reportApi.js";
import { useBranch } from "@contexts/BranchContext";
import {
  C,
  CARD_STYLE,
  fmt,
  KpiCard,
  StatusTag,
  PriorityTag,
  CompletionBar,
} from "./reportShared";

const { Text } = Typography;

const customerListCols = (onDrill) => [
  {
    title: "Customer",
    key: "cust",
    fixed: "left",
    render: (_, r) => (
      <div>
        <Text strong style={{ fontSize: 13 }}>
          {r.companyName}
        </Text>
        <Text type="secondary" style={{ display: "block", fontSize: 11 }}>
          {r.city}
          {r.category ? ` · ${r.category}` : ""}
        </Text>
      </div>
    ),
  },
  {
    title: "Total",
    dataIndex: ["tickets", "total"],
    width: 70,
    align: "center",
    render: fmt,
  },
  {
    title: "Closed",
    dataIndex: ["tickets", "done"],
    width: 70,
    align: "center",
    render: (v) =>
      v > 0 ? <Tag color="green">{v}</Tag> : <Text type="secondary">—</Text>,
  },
  {
    title: "In progress",
    dataIndex: ["tickets", "partialDone"],
    width: 96,
    align: "center",
    render: (v) =>
      v > 0 ? <Tag color="blue">{v}</Tag> : <Text type="secondary">—</Text>,
  },
  {
    title: "Rate",
    dataIndex: ["tickets", "completionRate"],
    width: 120,
    render: (v) => <CompletionBar rate={v} />,
  },
  {
    title: "",
    key: "action",
    width: 80,
    render: (_, r) => (
      <Button type="link" size="small" onClick={() => onDrill(r.customerId)}>
        Detail
      </Button>
    ),
  },
];

const recentTicketCols = [
  {
    title: "Ticket #",
    dataIndex: "ticketNo",
    width: 140,
    render: (v) => (
      <Text code style={{ fontSize: 11 }}>
        {v}
      </Text>
    ),
  },
  { title: "Subject", dataIndex: "subject", ellipsis: true },
  { title: "Customer", dataIndex: "customerName", width: 140, ellipsis: true },
  {
    title: "Category",
    dataIndex: "category",
    width: 120,
    render: (v) => <Tag>{v}</Tag>,
  },
  {
    title: "Status",
    dataIndex: "status",
    width: 110,
    render: (v) => <StatusTag status={v} />,
  },
  {
    title: "Priority",
    dataIndex: "priority",
    width: 90,
    render: (v) => <PriorityTag priority={v} />,
  },
  {
    title: "Date",
    dataIndex: "createdAt",
    width: 100,
    render: (v) => (
      <Text style={{ fontSize: 11 }}>{dayjs(v).format("DD-MM-YYYY")}</Text>
    ),
  },
  {
    title: "Closed",
    dataIndex: "closedAt",
    width: 100,
    render: (v) =>
      v ? (
        <Text style={{ fontSize: 11 }}>{dayjs(v).format("DD-MM-YYYY")}</Text>
      ) : (
        <Text type="secondary">—</Text>
      ),
  },
];

function CustomerDetailPanel({ data, isFetching, filters = {} }) {
  if (!data) return <EmptyState title="Customer not found" />;
  const t = data.tickets;
  const inProgress = t.inProgress ?? t.partialDone ?? 0;
  const waiting = t.waiting ?? 0;

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Card size="small" style={CARD_STYLE}>
        <Flex justify="space-between" align="center" gap={16} wrap="wrap">
          <div>
            <Text strong style={{ fontSize: 18, display: "block" }}>
              {data.companyName}
            </Text>
            <Text type="secondary">
              {data.city}
              {data.category ? ` · ${data.category}` : ""}
            </Text>
          </div>
          <Flex align="center" gap={12}>
            <Tag color={data.isActive ? "green" : "red"}>
              {data.isActive ? "Active" : "Inactive"}
            </Tag>
            <ReportsExportButton
              reportType="customer-detail"
              filters={{ ...filters, customerId: data.customerId }}
              buttonLabel="Export Customer Report"
              resourceName={data.companyName ?? "customer"}
            />
          </Flex>
        </Flex>
      </Card>

      <Row gutter={[12, 12]}>
        {[
          {
            icon: <FileTextOutlined />,
            label: "Total tickets",
            value: fmt(t.total),
            color: C.brand,
          },
          {
            icon: <ClockCircleOutlined />,
            label: "Open",
            value: fmt(t.pending),
            color: C.warn,
          },
          {
            icon: <SyncOutlined />,
            label: "In progress",
            value: fmt(inProgress),
            color: C.sky,
          },
          {
            icon: <PauseCircleOutlined />,
            label: "Pending",
            value: fmt(waiting),
            color: "#ca8a04",
          },
          {
            icon: <CheckCircleOutlined />,
            label: "Closed",
            value: fmt(t.done),
            color: C.success,
            sub: `${t.completionRate}% rate`,
          },
        ].map((k) => (
          <Col xs={12} sm={8} md={4} key={k.label}>
            <KpiCard {...k} />
          </Col>
        ))}
      </Row>

      <Card
        size="small"
        style={CARD_STYLE}
        title={<Text strong>Recent tickets</Text>}
      >
        <DataTable
          dataSource={t.recentTickets ?? []}
          columns={recentTicketCols}
          rowKey="id"
          loading={isFetching}
          scroll={{ x: 900 }}
          pagination={{ pageSize: 10, showTotal: (n) => `${n} tickets` }}
        />
      </Card>

      <Card
        size="small"
        style={CARD_STYLE}
        title={<Text strong>User breakdown</Text>}
      >
        <DataTable
          dataSource={data.technicianBreakdown ?? []}
          columns={[
            { title: "User", dataIndex: "fullName" },
            {
              title: "Employee ID",
              key: "employeeId",
              width: 100,
              render: (_, r) => r.employeeId ?? r.techId,
            },
            { title: "Total", dataIndex: "total", width: 70, align: "center" },
            {
              title: "Closed",
              dataIndex: "done",
              width: 70,
              align: "center",
            },
            {
              title: "Rate",
              dataIndex: "completionRate",
              width: 110,
              render: (v) => <CompletionBar rate={v} />,
            },
          ]}
          rowKey="technicianId"
          loading={isFetching}
          pagination={{ pageSize: 10, showTotal: (n) => `${n} users` }}
          scroll={{ x: 700 }}
        />
      </Card>
    </Space>
  );
}

export default function CustomerReportPanel({ preset, from, to, search = "", onSearchChange }) {
  const [page, setPage] = useState(1);
  const [drillId, setDrillId] = useState(null);
  const [debouncedSearch] = useDebounce(search, 300);
  const { branchQueryParam, hydrated } = useBranch();

  const params = useMemo(() => {
    const base = {
      ...(from && to ? { from, to } : { preset }),
      ...(debouncedSearch && { search: debouncedSearch }),
      page,
      limit: 20,
      ...(drillId && { customerId: drillId }),
    };
    if (branchQueryParam && branchQueryParam !== "all") {
      return { ...base, branchId: branchQueryParam };
    }
    return base;
  }, [preset, from, to, debouncedSearch, page, drillId, branchQueryParam]);
  const {
    data: res,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetCustomerReportQuery(params, {
    skip: !hydrated || branchQueryParam === undefined,
  });
  const result = res?.data;

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Flex align="center" gap={12} wrap="wrap" style={{ paddingTop: 8 }}>
        {!drillId && (
          <Input
            prefix={<SearchOutlined style={{ color: "#cbd5e1" }} />}
            placeholder="Company name / city"
            value={search}
            onChange={(e) => {
              onSearchChange?.(e.target.value);
              setPage(1);
            }}
            allowClear
            style={{ width: 260 }}
          />
        )}
        {drillId && (
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => {
              setDrillId(null);
              setPage(1);
            }}
          >
            Back to list
          </Button>
        )}
        {isFetching && !isLoading && <Spin size="small" />}
      </Flex>

      <QueryStateBoundary
        isLoading={isLoading || isFetching}
        isError={isError}
        error={error}
        onRetry={refetch}
        errorTitle="Failed to load customer report"
      >
        {result?.type === "detail" ? (
          <CustomerDetailPanel
            data={result.data}
            isFetching={isFetching}
            filters={{
              ...(from && to ? { from, to } : { preset }),
              ...(branchQueryParam && branchQueryParam !== "all"
                ? { branchId: branchQueryParam }
                : {}),
            }}
          />
        ) : result?.type === "list" ? (
          <>
            <Row gutter={[12, 12]}>
              {[
                {
                  label: "Total",
                  value: fmt(result.totals?.total),
                  color: C.brand,
                },
                {
                  label: "Open",
                  value: fmt(result.totals?.pending),
                  color: C.warn,
                },
                {
                  label: "In progress",
                  value: fmt(
                    result.totals?.inProgress ?? result.totals?.partialDone,
                  ),
                  color: C.sky,
                },
                {
                  label: "Pending",
                  value: fmt(result.totals?.waiting ?? 0),
                  color: "#ca8a04",
                },
                {
                  label: "Closed",
                  value: fmt(result.totals?.done),
                  color: C.success,
                },
                {
                  label: "Rate",
                  value: `${result.totals?.completionRate ?? 0}%`,
                  color: "#be123c",
                },
              ].map((k) => (
                <Col xs={12} sm={8} md={4} key={k.label}>
                  <KpiCard label={k.label} value={k.value} color={k.color} />
                </Col>
              ))}
            </Row>
            <DataTable
              dataSource={result.data ?? []}
              columns={customerListCols((id) => setDrillId(id))}
              rowKey="customerId"
              loading={isFetching}
              scroll={{ x: 900 }}
              meta={result.meta}
              onChange={(pagination) => setPage(pagination.current ?? 1)}
              onRow={(r) => ({
                onClick: () => setDrillId(r.customerId),
                style: { cursor: "pointer" },
              })}
            />
          </>
        ) : (
          <EmptyState title="No customer report data" />
        )}
      </QueryStateBoundary>
    </Space>
  );
}
