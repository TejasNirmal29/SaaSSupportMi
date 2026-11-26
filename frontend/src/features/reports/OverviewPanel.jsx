import { useSelector } from "react-redux";
import { useMemo } from "react";
import {
  Row,
  Col,
  Card,
  Space,
  Typography,
  Flex,
  Table,
  Collapse,
  Tag,
} from "antd";
import {
  UserOutlined,
  TrophyOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  FileTextOutlined,
  EnvironmentOutlined,
  ShopOutlined,
  RiseOutlined,
  AlertOutlined,
  WarningOutlined,
  PauseCircleOutlined,
} from "@ant-design/icons";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useGetOverviewQuery } from "@redux/api/reportApi.js";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import EmptyState from "@components/ui/EmptyState";
import { hasPlanFeature } from "@helpers/permissions";
import { useBranch } from "@contexts/BranchContext";
import {
  C,
  CARD_STYLE,
  fmt,
  KpiCard,
  RankBadge,
  CompletionBar,
} from "./reportShared";

const { Text } = Typography;

const STATUS_COLORS = [C.warn, C.sky, "#ca8a04", C.success];
const PRIORITY_COLORS = {
  URGENT: C.danger,
  HIGH: "#ea580c",
  MEDIUM: C.sky,
  LOW: C.success,
};

const topTechCols = [
  {
    title: "#",
    dataIndex: "rank",
    width: 44,
    render: (v) => <RankBadge rank={v} />,
  },
  {
    title: "User",
    key: "tech",
    render: (_, r) => (
      <div>
        <Text strong style={{ fontSize: 13 }}>
          {r.fullName}
        </Text>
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
    render: (v) => (
      <Tag color="green" style={{ fontWeight: 700 }}>
        {v}
      </Tag>
    ),
  },
  { title: "Total", dataIndex: "totalCalls", width: 60, align: "center" },
  {
    title: "Rate",
    dataIndex: "completionRate",
    width: 110,
    render: (v) => <CompletionBar rate={v} />,
  },
];

const topCustCols = [
  {
    title: "Customer",
    dataIndex: "companyName",
    render: (v, r) => (
      <div>
        <Text strong style={{ fontSize: 13 }}>
          {v}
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
    width: 60,
    align: "center",
    render: (v, r) => (
      <Text strong style={{ color: C.brand }}>
        {v ?? r.totalTickets ?? 0}
      </Text>
    ),
  },
  {
    title: "Closed",
    dataIndex: ["tickets", "done"],
    width: 70,
    align: "center",
    render: (v) => <Tag color="green">{v ?? 0}</Tag>,
  },
  {
    title: "Rate",
    dataIndex: ["tickets", "completionRate"],
    width: 110,
    render: (v) => <CompletionBar rate={v ?? 0} />,
  },
];

export default function OverviewPanel({ preset, from, to }) {
  const user = useSelector((state) => state.auth.user);
  const showSla = hasPlanFeature(user, "sla");
  const { branchQueryParam, hydrated } = useBranch();
  const params = useMemo(() => {
    const base = from && to ? { from, to } : { preset };
    if (branchQueryParam && branchQueryParam !== "all") {
      return { ...base, branchId: branchQueryParam };
    }
    return base;
  }, [preset, from, to, branchQueryParam]);
  const { data: res, isLoading, isFetching, isError, error, refetch } =
    useGetOverviewQuery(params, {
      skip: !hydrated || branchQueryParam === undefined,
    });
  const report = res?.data?.data;

  return (
    <QueryStateBoundary
      isLoading={isLoading || isFetching}
      isError={isError}
      error={error}
      onRetry={refetch}
      errorTitle="Failed to load overview"
    >
      {!report ? (
        <EmptyState title="No overview data" />
      ) : (
        <OverviewBody report={report} showSla={showSla} />
      )}
    </QueryStateBoundary>
  );
}

function OverviewBody({ report, showSla }) {
  const kpis = report.kpis ?? {};
  const sla = report.sla ?? {};
  const trend = report.dailyTrend ?? [];
  const byCategory = report.byCategory ?? [];
  const byPriority = report.byPriority ?? [];
  const byCity = report.byCity ?? [];
  const topTech = report.topTechnicians ?? [];
  const topCust = report.topCustomers ?? [];
  const inProgress = kpis.inProgress ?? kpis.partialDone ?? 0;
  const waiting = kpis.waiting ?? 0;

  const pieData = [
    { name: "Open", value: kpis.pending ?? 0 },
    { name: "In progress", value: inProgress },
    { name: "Pending", value: waiting },
    { name: "Closed", value: kpis.done ?? 0 },
  ].filter((d) => d.value > 0);

  const priorityChart = byPriority.map((p) => ({
    name: p.priority,
    Total: p.total,
    Open: p.open,
  }));

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Row gutter={[12, 12]}>
        {[
          {
            icon: <FileTextOutlined />,
            label: "Total tickets",
            value: fmt(kpis.totalTickets),
            color: C.brand,
          },
          {
            icon: <ClockCircleOutlined />,
            label: "Open",
            value: fmt(kpis.pending),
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
            value: fmt(kpis.done),
            color: C.success,
            sub: `${kpis.completionRate ?? 0}% completion`,
          },
          {
            icon: <UserOutlined />,
            label: "Active users",
            value: fmt(kpis.activeTechnicians),
            color: C.sky,
            sub: `of ${kpis.totalTechnicians ?? 0} total`,
          },
          {
            icon: <ShopOutlined />,
            label: "Active customers",
            value: fmt(kpis.activeCustomers),
            color: "#be123c",
          },
        ].map((k) => (
          <Col xs={12} sm={8} md={6} xl={3} key={k.label}>
            <KpiCard {...k} />
          </Col>
        ))}
      </Row>

      {showSla ? (
        <Row gutter={[12, 12]}>
          <Col xs={12} sm={8} md={6}>
            <KpiCard
              icon={<WarningOutlined />}
              label="SLA at risk"
              value={fmt(sla.atRisk)}
              color={C.warn}
              sub="Due within 2 hours"
            />
          </Col>
          <Col xs={12} sm={8} md={6}>
            <KpiCard
              icon={<AlertOutlined />}
              label="Currently overdue"
              value={fmt(sla.breached)}
              color={C.danger}
              sub="Past due and not closed"
            />
          </Col>
        </Row>
      ) : null}

      <Row gutter={[12, 12]}>
        <Col xs={24} lg={16}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={
              <Space>
                <RiseOutlined style={{ color: C.brand }} />
                <Text strong>Daily ticket trend</Text>
              </Space>
            }
          >
            <ResponsiveContainer width="100%" height={220}>
              <LineChart
                data={trend}
                margin={{ top: 4, right: 8, left: -10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 9 }}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke={C.brand}
                  strokeWidth={2}
                  dot={false}
                  name="Total"
                />
                <Line
                  type="monotone"
                  dataKey="done"
                  stroke={C.success}
                  strokeWidth={2}
                  dot={false}
                  name="Closed"
                />
                <Line
                  type="monotone"
                  dataKey="pending"
                  stroke={C.warn}
                  strokeWidth={1.5}
                  dot={false}
                  strokeDasharray="4 2"
                  name="Open"
                />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={<Text strong>Status mix</Text>}
          >
            {pieData.length === 0 ? (
              <EmptyState title="No tickets in period" />
            ) : (
              <Flex vertical align="center" gap={8}>
                <PieChart width={180} height={160}>
                  <Pie
                    data={pieData}
                    cx={90}
                    cy={80}
                    innerRadius={44}
                    outerRadius={70}
                    dataKey="value"
                    paddingAngle={2}
                  >
                    {pieData.map((d, i) => (
                      <Cell
                        key={d.name}
                        fill={STATUS_COLORS[i % STATUS_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
                <Flex wrap="wrap" gap={8} justify="center">
                  {pieData.map((d, i) => (
                    <Tag
                      key={d.name}
                      color={STATUS_COLORS[i % STATUS_COLORS.length]}
                      style={{ margin: 0 }}
                    >
                      {d.name}: {d.value}
                    </Tag>
                  ))}
                </Flex>
              </Flex>
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} lg={14}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={<Text strong>By category</Text>}
          >
            <ResponsiveContainer width="100%" height={200}>
              <BarChart
                data={byCategory.slice(0, 8)}
                barSize={14}
                barGap={4}
                margin={{ left: -10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="categoryName"
                  tick={{ fontSize: 9 }}
                  tickFormatter={(v) =>
                    v?.length > 10 ? `${v.slice(0, 10)}…` : v
                  }
                />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="total"
                  fill={`${C.brand}99`}
                  radius={[4, 4, 0, 0]}
                  name="Total"
                />
                <Bar
                  dataKey="done"
                  fill={C.success}
                  radius={[4, 4, 0, 0]}
                  name="Closed"
                />
              </BarChart>
            </ResponsiveContainer>
            <Table
              style={{ marginTop: 8 }}
              dataSource={byCategory}
              columns={[
                { title: "Category", dataIndex: "categoryName" },
                {
                  title: "Total",
                  dataIndex: "total",
                  width: 70,
                  align: "center",
                },
                {
                  title: "Closed",
                  dataIndex: "done",
                  width: 70,
                  align: "center",
                },
                {
                  title: "Open",
                  dataIndex: "pending",
                  width: 70,
                  align: "center",
                },
                {
                  title: "Rate",
                  dataIndex: "completionRate",
                  width: 80,
                  render: (v) => `${v}%`,
                },
              ]}
              rowKey="categoryId"
              size="small"
              pagination={false}
              scroll={{ x: 360, y: 180 }}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={<Text strong>Priority mix</Text>}
          >
            {priorityChart.length === 0 ? (
              <EmptyState title="No priority data" />
            ) : (
              <>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={priorityChart} barSize={16} margin={{ left: -10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Total" radius={[3, 3, 0, 0]}>
                      {priorityChart.map((p) => (
                        <Cell
                          key={p.name}
                          fill={PRIORITY_COLORS[p.name] ?? C.muted}
                        />
                      ))}
                    </Bar>
                    <Bar
                      dataKey="Open"
                      fill={`${C.warn}aa`}
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
                <Table
                  dataSource={byPriority}
                  columns={[
                    { title: "Priority", dataIndex: "priority" },
                    {
                      title: "Total",
                      dataIndex: "total",
                      width: 70,
                      align: "center",
                    },
                    {
                      title: "Open",
                      dataIndex: "open",
                      width: 70,
                      align: "center",
                    },
                  ]}
                  rowKey="priority"
                  size="small"
                  pagination={false}
                />
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={
              <Space>
                <TrophyOutlined style={{ color: "#faad14" }} />
                <Text strong>Top users</Text>
              </Space>
            }
          >
            <Table
              dataSource={topTech}
              columns={topTechCols}
              rowKey="technicianId"
              size="small"
              pagination={false}
              scroll={{ x: 360, y: 280 }}
              locale={{ emptyText: "No user activity" }}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            style={CARD_STYLE}
            title={
              <Space>
                <ShopOutlined style={{ color: C.sky }} />
                <Text strong>Top customers</Text>
              </Space>
            }
          >
            <Table
              dataSource={topCust}
              columns={topCustCols}
              rowKey={(r) => r.customerId ?? r.id}
              size="small"
              pagination={false}
              scroll={{ x: 360, y: 280 }}
              locale={{ emptyText: "No customer volume" }}
            />
          </Card>
        </Col>
      </Row>

      <Collapse
        ghost
        items={[
          {
            key: "city",
            label: (
              <Space>
                <EnvironmentOutlined style={{ color: C.purple }} />
                <Text strong>City breakdown</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  ({byCity.length})
                </Text>
              </Space>
            ),
            children: (
              <Table
                dataSource={byCity}
                columns={[
                  { title: "City", dataIndex: "city", width: 120 },
                  {
                    title: "Users",
                    dataIndex: "totalTechnicians",
                    width: 90,
                    align: "center",
                  },
                  {
                    title: "Tickets",
                    dataIndex: "totalTickets",
                    width: 90,
                    align: "center",
                  },
                  {
                    title: "Closed",
                    dataIndex: "done",
                    width: 80,
                    align: "center",
                    render: (v) => <Tag color="green">{v}</Tag>,
                  },
                  {
                    title: "Rate",
                    dataIndex: "completionRate",
                    width: 110,
                    render: (v) => <CompletionBar rate={v} />,
                  },
                ]}
                rowKey="city"
                size="small"
                pagination={false}
                scroll={{ x: 460 }}
              />
            ),
          },
        ]}
      />
    </Space>
  );
}
