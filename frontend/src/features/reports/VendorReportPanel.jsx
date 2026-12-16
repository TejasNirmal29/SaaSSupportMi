import { useMemo, useState } from "react";
import { Alert, Button, Card, Col, Flex, Input, Row, Space, Table, Tag, Typography } from "antd";
import { ArrowLeftOutlined, CheckCircleOutlined, SearchOutlined, ShopOutlined } from "@ant-design/icons";
import { useDebounce } from "use-debounce";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { useGetVendorReportQuery } from "@redux/api/reportApi";
import { useBranch } from "@contexts/BranchContext";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import { hasPermission, P } from "@helpers/permissions";
import { C, CARD_STYLE, fmt, KpiCard } from "./reportShared";

const hours = (n) => n == null ? "—" : `${n.toFixed(1)} h`;
const rate = (r) => r.assignments ? `${(100 * r.completed / r.assignments).toFixed(1)}%` : "—";
const date = (value) => value ? new Date(value).toLocaleString() : "—";
const status = (value) => value ? <Tag>{value.replaceAll("_", " ")}</Tag> : "—";

export default function VendorReportPanel({ preset, from, to, search, onSearchChange }) {
  const [page, setPage] = useState(1);
  const [vendorId, setVendorId] = useState(null);
  const [debouncedSearch] = useDebounce(search.trim(), 300);
  const { branchQueryParam, hydrated } = useBranch();
  const user = useSelector((s) => s.auth?.user);
  const params = useMemo(() => ({
    ...(from && to ? { from, to } : { preset }),
    ...(branchQueryParam && branchQueryParam !== "all" ? { branchId: branchQueryParam } : {}),
    ...(vendorId ? { vendorId } : debouncedSearch ? { search: debouncedSearch } : {}),
    page, limit: 20,
  }), [preset, from, to, branchQueryParam, vendorId, debouncedSearch, page]);
  const { currentData: response, isFetching, isError, error, refetch } = useGetVendorReportQuery(params, {
    skip: !hydrated || branchQueryParam === undefined,
  });
  const result = response?.data;
  const changePage = (p) => setPage(p);
  const pagination = (total) => ({ current: page, pageSize: 20, total, onChange: changePage, showSizeChanger: false });
  const columns = [
    { title: "Vendor", dataIndex: "name", render: (name, row) => (
      <Button type="link" style={{ padding: 0 }} onClick={() => { setVendorId(row.id); setPage(1); }}>{name}</Button>
    ) },
    { title: "Code", dataIndex: "code" },
    { title: "Status", dataIndex: "isActive", render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Active" : "Inactive"}</Tag> },
    { title: "Tickets", dataIndex: "tickets" },
    { title: "Assignments", dataIndex: "assignments" },
    { title: "In progress", dataIndex: "inProgress" },
    { title: "Completed", dataIndex: "completed" },
    { title: "Pending approvals", dataIndex: "pendingApprovals" },
    { title: "Avg. completion", dataIndex: "averageCompletionHours", render: hours },
    { title: "Completion rate", key: "rate", render: (_, row) => rate(row) },
  ];
  const detailColumns = [
    { title: "Ticket", key: "ticket", render: (_, row) =>
      hasPermission(user, P.TICKETS_READ)
        ? <Link to={`/super-admin/tickets/${row.ticket.id}`}>{row.ticket.ticketNo}</Link>
        : row.ticket.ticketNo },
    { title: "Subject", key: "subject", render: (_, row) => row.ticket.subject },
    { title: "Ticket status", key: "status", render: (_, row) => status(row.ticket.status) },
    { title: "Work status", dataIndex: "workStatus", render: status },
    { title: "Assigned", dataIndex: "assignedAt", render: date },
    { title: "Completed", dataIndex: "completedAt", render: date },
    { title: "Assignment", dataIndex: "isActive", render: (v, row) => v ? "Active" : row.completedAt ? "Completed" : "Revoked" },
  ];
  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Flex gap={12} align="center" wrap="wrap">
        {vendorId ? <Button icon={<ArrowLeftOutlined />} onClick={() => { setVendorId(null); setPage(1); }}>Back to vendors</Button>
          : <Input prefix={<SearchOutlined />} placeholder="Search vendor name or code" allowClear maxLength={100}
            value={search} onChange={(e) => { onSearchChange(e.target.value); setPage(1); }}
            style={{ maxWidth: 320 }} />}
      </Flex>
      <QueryStateBoundary isLoading={isFetching && !result} isError={isError} error={error}
        onRetry={refetch} errorTitle="Failed to load vendor report">
        {result && <>
          {vendorId && <Typography.Title level={4}>{result.vendor?.name}</Typography.Title>}
          <Row gutter={[12, 12]}>
            {(vendorId ? [
              ["Unique tickets", result.metrics.tickets], ["Assignments", result.metrics.assignments],
              ["In progress", result.metrics.inProgress], ["Completed", result.metrics.completed],
              ["Pending approvals", result.metrics.pendingApprovals],
              ["Avg. completion", hours(result.metrics.averageCompletionHours)],
              ["Completion rate", rate(result.metrics)],
            ] : [
              ["Total vendors", result.summary.totalVendors], ["Active vendors", result.summary.activeVendors],
              ["Unique tickets", result.summary.tickets], ["Assignments", result.summary.assignments],
              ["In progress", result.summary.inProgress], ["Completed", result.summary.completed],
              ["Pending approvals", result.summary.pendingApprovals],
              ["Avg. completion", hours(result.summary.averageCompletionHours)], ["Completion rate", rate(result.summary)],
            ]).map(([label, value]) => <Col xs={12} sm={8} lg={6} key={label}>
              <KpiCard label={label} value={typeof value === "number" ? fmt(value) : value}
                color={C.brand} icon={label === "Completed" ? <CheckCircleOutlined /> : <ShopOutlined />} />
            </Col>)}
          </Row>
          <Typography.Text type="secondary">
            Assignments use the selected assignment dates. Pending approvals use request dates.
            Completion reflects approved ticket closure. Vendor counts cover the organization.
            Summary metrics follow the selected period and branch.
          </Typography.Text>
          {!vendorId && result.summary.assignments === 0 && (
            <Alert type="info" showIcon message="No vendor assignments in this period"
              description="Try another date range or branch to see vendor activity." />
          )}
          <Card size="small" style={CARD_STYLE} title={vendorId ? "Assignment history" : "Vendor performance"}>
            <Table rowKey="id" size="small" loading={isFetching}
              columns={vendorId ? detailColumns : columns}
              dataSource={vendorId ? result.assignments.data : result.data}
              pagination={pagination(vendorId ? result.assignments.total : result.meta.total)}
              scroll={{ x: vendorId ? 850 : 1050 }}
              locale={{ emptyText: vendorId ? "No assignments in this period" : "No vendors found" }} />
          </Card>
        </>}
      </QueryStateBoundary>
    </Space>
  );
}
