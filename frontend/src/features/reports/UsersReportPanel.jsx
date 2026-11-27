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
  Tabs,
} from "antd";
import {
  UserOutlined,
  TrophyOutlined,
  ArrowLeftOutlined,
  SearchOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  FileTextOutlined,
  PauseCircleOutlined,
} from "@ant-design/icons";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import DataTable from "@components/DataTable";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import EmptyState from "@components/ui/EmptyState";
import ReportsExportButton from "@views/SuperAdmin/ReportsAndPerformance/ExportButton";
import { useGetTechReportQuery } from "@redux/api/reportApi.js";
import Constants from "@constants";
import { useBranch } from "@contexts/BranchContext";
import {
  C,
  CARD_STYLE,
  fmt,
  KpiCard,
  StatusTag,
  PriorityTag,
  RankBadge,
  CompletionBar,
} from "./reportShared";

const { Text } = Typography;
const CLOCK_IN_ENABLED = !!Constants.APP.FEATURES.CLOCK_IN_OUT;

const techListCols = (onDrill) => [
  {
    title: "User",
    key: "tech",
    fixed: "left",
    render: (_, r) => (
      <Flex gap={10} align="center">
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            background: `${C.brand}18`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: 13,
            color: C.brand,
            flexShrink: 0,
          }}
        >
          {r.initials}
        </div>
        <div>
          <Text strong style={{ fontSize: 13 }}>
            {r.fullName}
          </Text>
          <Text type="secondary" style={{ display: "block", fontSize: 11 }}>
            {r.city} · {r.employeeId ?? r.techId}
          </Text>
        </div>
      </Flex>
    ),
  },
  {
    title: "Total",
    dataIndex: ["tickets", "total"],
    width: 62,
    align: "center",
    render: fmt,
  },
  {
    title: "Open",
    dataIndex: ["tickets", "pending"],
    width: 70,
    align: "center",
    render: (v) =>
      v > 0 ? <Tag color="orange">{v}</Tag> : <Text type="secondary">—</Text>,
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
    title: "Closed",
    dataIndex: ["tickets", "done"],
    width: 70,
    align: "center",
    render: (v) =>
      v > 0 ? <Tag color="green">{v}</Tag> : <Text type="secondary">—</Text>,
  },
  {
    title: "Rate",
    dataIndex: ["tickets", "completionRate"],
    width: 120,
    render: (v) => <CompletionBar rate={v} />,
  },
  {
    title: "Days",
    dataIndex: "daysWorked",
    width: 60,
    align: "center",
    render: (v) => <Text style={{ fontSize: 11 }}>{v}d</Text>,
  },
  {
    title: "",
    key: "action",
    width: 80,
    fixed: "right",
    render: (_, r) => (
      <Button
        type="link"
        size="small"
        onClick={(e) => {
          e.stopPropagation();
          onDrill(r.technicianId);
        }}
      >
        Detail
      </Button>
    ),
  },
];

const leaderCols = [
  {
    title: "#",
    dataIndex: "rank",
    width: 48,
    align: "center",
    render: (v) => <RankBadge rank={v} />,
  },
  {
    title: "Name",
    dataIndex: "fullName",
    render: (v, r) => (
      <div>
        <Text strong>{v}</Text>
        <Text type="secondary" style={{ display: "block", fontSize: 11 }}>
          {r.city}
        </Text>
      </div>
    ),
  },
  {
    title: "Closed",
    dataIndex: "done",
    width: 70,
    align: "center",
    render: (v) => <Tag color="green">{v}</Tag>,
  },
  { title: "Total", dataIndex: "totalCalls", width: 58, align: "center" },
  {
    title: "Rate",
    dataIndex: "completionRate",
    width: 110,
    render: (v) => <CompletionBar rate={v} />,
  },
  {
    title: "Days",
    dataIndex: "daysWorked",
    width: 50,
    align: "center",
    render: (v) => (
      <Text type="secondary" style={{ fontSize: 11 }}>
        {v}d
      </Text>
    ),
  },
];

const timesheetCols = [
  { title: "Date", dataIndex: "date", width: 110 },
  {
    title: "Clock In",
    dataIndex: "clockIn",
    width: 100,
    render: (v) =>
      v ? (
        <Text style={{ fontSize: 12 }}>{dayjs(v).format("hh:mm A")}</Text>
      ) : (
        <Text type="secondary">—</Text>
      ),
  },
  {
    title: "Clock Out",
    dataIndex: "clockOut",
    width: 100,
    render: (v) =>
      v ? (
        <Text style={{ fontSize: 12 }}>{dayjs(v).format("hh:mm A")}</Text>
      ) : (
        <Text type="secondary">—</Text>
      ),
  },
  {
    title: "Hours",
    dataIndex: "hoursWorked",
    width: 80,
    align: "center",
    render: (v) =>
      v != null ? (
        <Tag color={v >= 8 ? "green" : v >= 6 ? "orange" : "red"}>{v}h</Tag>
      ) : (
        <Tag color="default">Absent</Tag>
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

function UserDetailPanel({ data, isFetching, filters = {} }) {
  if (!data) return <EmptyState title="User not found" />;
  const t = data.tickets;
  const inProgress = t.inProgress ?? t.partialDone ?? 0;
  const waiting = t.waiting ?? 0;
  const ts = data.timesheetSummary;

  const catChartData = (data.ticketsByCategory ?? []).slice(0, 8).map((c) => ({
    name: c.category.length > 12 ? `${c.category.slice(0, 12)}…` : c.category,
    Total: c.total,
    Closed: c.done,
  }));

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Card
        size="small"
        style={{ ...CARD_STYLE, borderLeft: `4px solid ${C.brand}` }}
      >
        <Flex justify="space-between" align="center" gap={14} wrap="wrap">
          <Flex gap={14} align="center" wrap="wrap">
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 12,
                background: `${C.brand}18`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: 18,
                color: C.brand,
              }}
            >
              {data.initials}
            </div>
            <div>
              <Flex gap={8} align="center">
                <Text strong style={{ fontSize: 18 }}>
                  {data.fullName}
                </Text>
                <Tag color={data.isActive ? "success" : "error"}>
                  {data.isActive ? "Active" : "Inactive"}
                </Tag>
              </Flex>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {data.employeeId ?? data.techId} · {data.city}
              </Text>
            </div>
          </Flex>
          <ReportsExportButton
            reportType="technician-detail"
            filters={{ ...filters, technicianId: data.technicianId }}
            buttonLabel="Export User Report"
            resourceName={data.fullName ?? "user"}
          />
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
          ...(CLOCK_IN_ENABLED
            ? [
                {
                  icon: <ClockCircleOutlined />,
                  label: "Days worked",
                  value: ts?.daysPresent ?? 0,
                  color: C.sky,
                },
                {
                  icon: <ClockCircleOutlined />,
                  label: "Total hours",
                  value: ts?.totalHours ?? 0,
                  color: C.sky,
                  suffix: "h",
                },
              ]
            : []),
        ].map((k) => (
          <Col xs={12} sm={8} md={4} key={k.label}>
            <KpiCard {...k} />
          </Col>
        ))}
      </Row>

      {catChartData.length > 0 && (
        <Card
          size="small"
          style={CARD_STYLE}
          title={<Text strong>Tickets by category</Text>}
        >
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={catChartData} barSize={14} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="Total" fill={`${C.brand}80`} radius={[3, 3, 0, 0]} />
              <Bar dataKey="Closed" fill={C.success} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {CLOCK_IN_ENABLED ? (
        <Card
          size="small"
          style={CARD_STYLE}
          title={
            <Space>
              <ClockCircleOutlined style={{ color: C.sky }} />
              <Text strong>Timesheet</Text>
              <Tag>{data.timesheet?.length ?? 0} days</Tag>
            </Space>
          }
        >
          <DataTable
            dataSource={data.timesheet ?? []}
            columns={timesheetCols}
            rowKey="date"
            loading={isFetching}
            scroll={{ x: 400 }}
            pagination={false}
          />
        </Card>
      ) : null}

      <Card
        size="small"
        style={CARD_STYLE}
        title={
          <Space>
            <FileTextOutlined style={{ color: C.brand }} />
            <Text strong>Recent tickets</Text>
            <Tag>{t.recentTickets?.length ?? 0}</Tag>
          </Space>
        }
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
        title={
          <Space>
            <TrophyOutlined style={{ color: "#faad14" }} />
            <Text strong>Leaderboard (this period)</Text>
          </Space>
        }
      >
        <DataTable
          dataSource={data.leaderboard ?? []}
          columns={leaderCols}
          rowKey="technicianId"
          loading={isFetching}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 560 }}
        />
      </Card>
    </Space>
  );
}

export default function TechReportPanel({ preset, from, to, search = "", onSearchChange }) {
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
      ...(drillId && { technicianId: drillId }),
    };
    if (branchQueryParam && branchQueryParam !== "all") {
      return { ...base, branchId: branchQueryParam };
    }
    return base;
  }, [preset, from, to, debouncedSearch, page, drillId, branchQueryParam]);
  const { data: res, isLoading, isFetching, isError, error, refetch } =
    useGetTechReportQuery(params, {
      skip: !hydrated || branchQueryParam === undefined,
    });
  const result = res?.data;

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Flex align="center" gap={12} wrap="wrap" style={{ paddingTop: 8 }}>
        {!drillId && (
          <Input
            prefix={<SearchOutlined style={{ color: "#cbd5e1" }} />}
            placeholder="Name / city / ID"
            value={search}
            onChange={(e) => {
              onSearchChange?.(e.target.value);
              setPage(1);
            }}
            allowClear
            style={{ width: 240 }}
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
        errorTitle="Failed to load user report"
      >
        {result?.type === "detail" ? (
          <UserDetailPanel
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
          <Tabs
            type="card"
            defaultActiveKey="list"
            items={[
              {
                key: "list",
                label: (
                  <Space>
                    <UserOutlined />
                    Users
                  </Space>
                ),
                children: (
                  <DataTable
                    dataSource={result.summary?.data ?? []}
                    columns={techListCols((id) => setDrillId(id))}
                    rowKey="technicianId"
                    loading={isFetching}
                    scroll={{ x: 900 }}
                    meta={result.summary?.meta}
                    onChange={(pagination) => setPage(pagination.current ?? 1)}
                    onRow={(r) => ({
                      onClick: () => setDrillId(r.technicianId),
                      style: { cursor: "pointer" },
                    })}
                  />
                ),
              },
              {
                key: "leaderboard",
                label: (
                  <Space>
                    <TrophyOutlined />
                    Leaderboard
                  </Space>
                ),
                children: (
                  <DataTable
                    dataSource={result.leaderboard ?? []}
                    columns={[
                      ...leaderCols,
                      {
                        title: "",
                        key: "action",
                        width: 70,
                        render: (_, r) => (
                          <Button
                            type="link"
                            size="small"
                            onClick={() => setDrillId(r.technicianId)}
                          >
                            Detail
                          </Button>
                        ),
                      },
                    ]}
                    rowKey="technicianId"
                    loading={isFetching}
                    scroll={{ x: 650 }}
                    pagination={{ pageSize: 20 }}
                  />
                ),
              },
            ]}
          />
        ) : (
          <EmptyState title="No user report data" />
        )}
      </QueryStateBoundary>
    </Space>
  );
}
