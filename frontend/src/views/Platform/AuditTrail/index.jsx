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
import { SearchOutlined, FileTextOutlined } from "@ant-design/icons";
import { useDebounce } from "use-debounce";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import DataTable from "@components/DataTable";
import Constants from "@constants";
import {
  useListPlatformAuditQuery,
  useListOrganizationsQuery,
} from "@redux/api/platformApi";
import {
  AUDIT_ACTIONS,
  AUDIT_ACTION_COLORS,
  formatAuditAction,
} from "@helpers/auditActions";

const { Text } = Typography;

export default function PlatformAuditTrail() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [filters, setFilters] = useState({
    search: "",
    action: undefined,
    organizationId: undefined,
    actorType: undefined,
    dateRange: null,
  });
  const [debouncedFilters] = useDebounce(filters, 400);

  const { data: orgsRes } = useListOrganizationsQuery();
  const orgs = orgsRes?.data ?? [];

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
      ...(debouncedFilters.organizationId && {
        organizationId: debouncedFilters.organizationId,
      }),
      ...(debouncedFilters.actorType && { actorType: debouncedFilters.actorType }),
      ...(fromDate && { fromDate }),
      ...(toDate && { toDate }),
    }),
    [page, limit, debouncedFilters, fromDate, toDate],
  );

  const { data, isFetching } = useListPlatformAuditQuery(queryParams);
  const rows = data?.data?.data ?? [];
  const meta = data?.data?.meta;

  const columns = useMemo(
    () => [
      {
        title: "When",
        dataIndex: "createdAt",
        width: 170,
        render: (v) => dayjs(v).format("DD MMM YYYY HH:mm"),
      },
      {
        title: "Action",
        dataIndex: "action",
        render: (a) => (
          <Tag color={AUDIT_ACTION_COLORS[a] || "purple"}>
            {formatAuditAction(a)}
          </Tag>
        ),
      },
      {
        title: "Organization",
        render: (_, r) =>
          r.organization ? (
            <Space direction="vertical" size={0}>
              <Text>{r.organization.name}</Text>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {r.organization.slug}
              </Text>
            </Space>
          ) : (
            <Tag>Platform</Tag>
          ),
      },
      { title: "Actor", dataIndex: "actorName" },
      {
        title: "Entity",
        render: (_, r) => (
          <Text>
            {r.entityType}
            {r.ticket?.ticketNo ? ` · ${r.ticket.ticketNo}` : ""}
          </Text>
        ),
      },
      {
        title: "",
        width: 70,
        render: (_, r) => (
          <Button
            type="text"
            icon={<FileTextOutlined />}
            onClick={() =>
              navigate(`${Constants.Paths.PLATFORM_AUDIT}/${r.id}`)
            }
          />
        ),
      },
    ],
    [navigate],
  );

  return (
    <AppLayout>
      <PageShell
        title="Audit"
        subtitle="All tenants + platform actions"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_HOME}
      >
        <Card style={{ marginBottom: 16 }}>
          <Flex vertical gap={12}>
            <Text strong>Filters</Text>
            <Space wrap size={12}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search actor, org, entity, IP…"
                value={filters.search}
                onChange={(e) => {
                  setFilters((p) => ({ ...p, search: e.target.value }));
                  setPage(1);
                }}
                style={{ width: 280 }}
              />
              <Select
                allowClear
                showSearch
                placeholder="Action"
                value={filters.action}
                onChange={(action) => {
                  setFilters((p) => ({ ...p, action }));
                  setPage(1);
                }}
                options={AUDIT_ACTIONS.map((value) => ({
                  value,
                  label: formatAuditAction(value),
                }))}
                style={{ width: 220 }}
                optionFilterProp="label"
              />
              <Select
                allowClear
                showSearch
                placeholder="Organization"
                value={filters.organizationId}
                onChange={(organizationId) => {
                  setFilters((p) => ({ ...p, organizationId }));
                  setPage(1);
                }}
                options={orgs.map((o) => ({
                  value: o.id,
                  label: `${o.name} (${o.slug})`,
                }))}
                style={{ width: 240 }}
                optionFilterProp="label"
              />
              <Select
                allowClear
                placeholder="Actor type"
                value={filters.actorType}
                onChange={(actorType) => {
                  setFilters((p) => ({ ...p, actorType }));
                  setPage(1);
                }}
                options={[
                  { value: "USER", label: "User" },
                  { value: "CUSTOMER", label: "Customer" },
                ]}
                style={{ width: 140 }}
              />
              <DatePicker.RangePicker
                value={filters.dateRange}
                onChange={(dateRange) => {
                  setFilters((p) => ({ ...p, dateRange: dateRange ?? null }));
                  setPage(1);
                }}
                style={{ width: 280 }}
              />
              <Tag
                style={{ cursor: "pointer", lineHeight: "30px" }}
                onClick={() => {
                  setFilters({
                    search: "",
                    action: undefined,
                    organizationId: undefined,
                    actorType: undefined,
                    dateRange: null,
                  });
                  setPage(1);
                }}
              >
                Clear
              </Tag>
            </Space>
          </Flex>
        </Card>

        <Card styles={{ body: { padding: 0 } }}>
          <DataTable
            rowKey="id"
            columns={columns}
            dataSource={rows}
            loading={isFetching}
            pagination={{
              current: page,
              pageSize: limit,
              total: meta?.total ?? 0,
              showSizeChanger: true,
              onChange: (p, ps) => {
                setPage(p);
                setLimit(ps);
              },
            }}
            scroll={{ x: 960 }}
          />
        </Card>
      </PageShell>
    </AppLayout>
  );
}
