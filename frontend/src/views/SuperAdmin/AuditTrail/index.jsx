import { useMemo, useState } from "react";
import {
  Button,
  Card,
  DatePicker,
  Flex,
  Input,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  SearchOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
} from "@ant-design/icons";
import { useDebounce } from "use-debounce";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";

import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import DataTable from "@components/DataTable";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import TableSkeleton from "@components/ui/TableSkeleton";
import { useListAuditLogsQuery } from "@redux/api/auditApi";
import {
  ACTION_COLORS,
  ENTITY_COLORS,
  ACTOR_COLORS,
  formatAction,
  formatActorType,
  formatDateTime,
  formatDetailPreview,
  formatEntityType,
} from "./formatters";
import { hasPermission, P } from "@helpers/permissions";
import { AUDIT_ACTIONS } from "@helpers/auditActions";

const { Text, Paragraph } = Typography;

const AuditTrailPage = () => {
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const canReadAudit = hasPermission(user, P.AUDIT_READ);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [filters, setFilters] = useState({
    search: "",
    action: undefined,
    entityType: undefined,
    actorType: undefined,
    dateRange: null,
  });
  // debounce the whole filters object so searches and filter combos are sent together
  const [debouncedFilters] = useDebounce(filters, 400);

  const fromDate = debouncedFilters.dateRange?.[0]
    ? dayjs(debouncedFilters.dateRange[0]).startOf("day").toISOString()
    : undefined;
  const toDate = debouncedFilters.dateRange?.[1]
    ? dayjs(debouncedFilters.dateRange[1]).endOf("day").toISOString()
    : undefined;

  const queryParams = useMemo(
    () => ({
      page,
      limit,
      ...(debouncedFilters.search && { search: debouncedFilters.search }),
      ...(debouncedFilters.action && { action: debouncedFilters.action }),
      ...(debouncedFilters.entityType && { entityType: debouncedFilters.entityType }),
      ...(debouncedFilters.actorType && { actorType: debouncedFilters.actorType }),
      ...(fromDate && { fromDate }),
      ...(toDate && { toDate }),
    }),
    [page, limit, debouncedFilters, fromDate, toDate],
  );

  const { data, isLoading, isFetching, isError, error, refetch } =
    useListAuditLogsQuery(queryParams, {
    skip: !canReadAudit,
  });

  const rows = Array.isArray(data?.data?.data) ? data.data.data : [];
  const meta = data?.data?.meta;

  const ALLOWED_ACTIONS = AUDIT_ACTIONS;

  const actionOptions = useMemo(() => {
    const values = new Set([
      // prefer allowed actions only to avoid sending invalid enum values
      ...Object.keys(ACTION_COLORS).filter((k) => ALLOWED_ACTIONS.includes(k)),
      ...rows.map((row) => row?.action).filter(Boolean).filter((v) => ALLOWED_ACTIONS.includes(v)),
    ]);
    return Array.from(values).sort();
  }, [rows]);

  const entityTypeOptions = useMemo(() => {
    const values = new Set([
      ...Object.keys(ENTITY_COLORS),
      ...rows.map((row) => row?.entityType).filter(Boolean),
    ]);
    return Array.from(values).sort();
  }, [rows]);

  const actorTypeOptions = useMemo(() => {
    const values = new Set([
      "USER",
      "CUSTOMER",
      ...rows.map((row) => row?.actorType).filter(Boolean),
    ]);
    return Array.from(values).sort();
  }, [rows]);

  const handleReset = () => {
    setFilters({
      search: "",
      action: undefined,
      entityType: undefined,
      actorType: undefined,
      dateRange: null,
    });
    setPage(1);
  };

  const tableHeader = (
    <Card
      size="small"
      style={{ borderRadius: 18, border: "1px solid #e5e7eb" }}
      styles={{ body: { padding: 16 } }}
    >
      <Flex vertical gap={12}>
        <Flex justify="space-between" align="center" wrap gap={12}>
          <div>
            <Text strong style={{ fontSize: 16, display: "block" }}>
              Audit filters
            </Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Search by action, entity, actor, or date range.
            </Text>
          </div>
        </Flex>

        <Space size={12} wrap align="start">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search user, entity, ticket, IP..."
            value={filters.search}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, search: e.target.value }));
              setPage(1);
            }}
            style={{ width: 280, borderRadius: 12 }}
          />
          <Select
            allowClear
            showSearch
            placeholder="Action"
            value={filters.action}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, action: value }));
              setPage(1);
            }}
            options={actionOptions.map((value) => ({
              label: formatAction(value),
              value,
            }))}
            style={{ width: 220 }}
            popupMatchSelectWidth={false}
            optionFilterProp="label"
          />
          <Select
            allowClear
            showSearch
            placeholder="Entity type"
            value={filters.entityType}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, entityType: value }));
              setPage(1);
            }}
            options={entityTypeOptions.map((value) => ({
              label: formatEntityType(value),
              value,
            }))}
            style={{ width: 180 }}
            optionFilterProp="label"
          />
          <Select
            allowClear
            showSearch
            placeholder="Actor type"
            value={filters.actorType}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, actorType: value }));
              setPage(1);
            }}
            options={actorTypeOptions.map((value) => ({
              label: formatActorType(value),
              value,
            }))}
            style={{ width: 180 }}
            optionFilterProp="label"
          />
          <DatePicker.RangePicker
            value={filters.dateRange}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, dateRange: value ?? null }));
              setPage(1);
            }}
            allowClear
            style={{ width: 280, borderRadius: 12 }}
            placeholder={["From date", "To date"]}
          />
          <Tag
            onClick={handleReset}
            color="default"
            style={{ cursor: "pointer", margin: 0, lineHeight: "30px", borderRadius: 999, padding: "0 10px" }}
          >
            Clear filters
          </Tag>
        </Space>
      </Flex>
    </Card>
  );

  const columns = useMemo(
    () => [
      {
        title: "Timestamp",
        dataIndex: "createdAt",
        width: 180,
        render: (value) => (
          <Flex vertical gap={2}>
            <Text style={{ fontSize: 12, fontWeight: 600 }}>
              {formatDateTime(value)}
            </Text>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {dayjs(value).format("DD MMM YYYY")}
            </Text>
          </Flex>
        ),
      },
      {
        title: "Action",
        dataIndex: "action",
        width: 180,
        render: (value) => (
          <Tag color={ACTION_COLORS[value] || "default"} style={{ borderRadius: 999, fontWeight: 600 }}>
            {formatAction(value)}
          </Tag>
        ),
      },
      {
        title: "Entity",
        width: 180,
        render: (_, row) => (
          <Flex vertical gap={4}>
            <Tag color={ENTITY_COLORS[row.entityType] || "default"} style={{ width: "fit-content", margin: 0 }}>
              {formatEntityType(row.entityType)}
            </Tag>
            <Text type="secondary" style={{ fontSize: 12, wordBreak: "break-all" }}>
              {row.entityId}
            </Text>
          </Flex>
        ),
      },
      {
        title: "Actor",
        width: 180,
        render: (_, row) => (
          <Flex vertical gap={4}>
            <Text strong style={{ fontSize: 13 }}>
              {row.actorName}
            </Text>
            <Tag color={ACTOR_COLORS[row.actorType] || "default"} style={{ width: "fit-content", margin: 0 }}>
              {formatActorType(row.actorType)}
            </Tag>
          </Flex>
        ),
      },
      {
        title: "Reference",
        width: 160,
        render: (_, row) =>
          row.ticket?.ticketNo ? (
            <Tag icon={<FileTextOutlined />} color="purple" style={{ margin: 0 }}>
              {row.ticket.ticketNo}
            </Tag>
          ) : (
            <Text type="secondary">—</Text>
          ),
      },
      {
        title: "IP",
        dataIndex: "ipAddress",
        width: 140,
        render: (value) => (
          <Tag icon={<ClockCircleOutlined />} color={value ? "cyan" : "default"} style={{ margin: 0 }}>
            {value || "—"}
          </Tag>
        ),
      },
      {
        title: "Detail",
        width: 320,
        render: (_, row) => {
          const text = formatDetailPreview(row.detail, 3);
          return (
            <div
              style={{
                background: "linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)",
                border: "1px solid #e2e8f0",
                borderRadius: 14,
                padding: "10px 12px",
              }}
            >
              <Paragraph
                ellipsis={{ rows: 2, tooltip: text }}
                style={{
                  marginBottom: 0,
                  fontSize: 12,
                  whiteSpace: "normal",
                  fontFamily:
                    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                }}
              >
                {text}
              </Paragraph>
            </div>
          );
        },
      },
      {
        key: "action",
        title: "View",
        width: 110,
        render: (_, row) => (
          <Button size="small" onClick={() => navigate(`/super-admin/audit-trail/${row.id}`)}>
            View
          </Button>
        ),
      },
    ],
    [navigate],
  );

  if (!canReadAudit) {
    return (
      <AppLayout>
        <PageShell
          title="Audit Log"
          subtitle="Organization activity"
          roleTag="Org Admin"
          backPath="/super-admin/settings"
        >
          <Card>
            <Text type="secondary">You do not have permission to view audit logs.</Text>
          </Card>
        </PageShell>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageShell
        title="Audit Log"
        subtitle="Organization-scoped action history (this tenant only)"
        roleTag="Org Admin"
        backPath="/super-admin/settings"
      >
        <QueryStateBoundary
          isLoading={isLoading}
          isError={isError}
          error={error}
          onRetry={refetch}
          errorTitle="Failed to load audit log"
          loadingFallback={<TableSkeleton />}
        >
          <DataTable
            dataSource={rows}
            columns={columns}
            rowKey="id"
            loading={isFetching && !isLoading}
            meta={meta}
            topContent={tableHeader}
            scroll={{ x: 1000 }}
            onChange={(nextPage, nextLimit) => {
              setPage(nextPage);
              setLimit(nextLimit);
            }}
          />
        </QueryStateBoundary>
      </PageShell>
    </AppLayout>
  );
};

export default AuditTrailPage;
