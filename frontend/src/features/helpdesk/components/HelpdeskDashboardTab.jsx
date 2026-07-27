import { Alert, Card, Col, Row, Skeleton, Space, Statistic, Typography } from "antd";
import { useGetHelpdeskStatsQuery } from "@redux/api/helpdeskApi";

const { Text } = Typography;

function StatCard({ title, value, hint }) {
  return (
    <Card size="small" style={{ height: "100%", borderRadius: 12 }}>
      <Statistic title={title} value={value ?? "—"} />
      {hint ? (
        <Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}

export default function HelpdeskDashboardTab() {
  const { data, isLoading, isError } = useGetHelpdeskStatsQuery();

  if (isLoading) {
    return (
      <Row gutter={[16, 16]}>
        {Array.from({ length: 6 }, (_, i) => (
          <Col key={i} xs={24} sm={12} lg={8}>
            <Card size="small">
              <Skeleton active paragraph={{ rows: 2 }} />
            </Card>
          </Col>
        ))}
      </Row>
    );
  }

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      {isError ? (
        <Alert
          type="warning"
          showIcon
          message="Could not load dashboard metrics."
        />
      ) : null}
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={8}>
          <StatCard title="Open tickets" value={data?.open} />
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <StatCard title="Unassigned" value={data?.unassigned} />
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <StatCard
            title="SLA breached"
            value={data?.breachedSla}
            hint="Open tickets past resolution due time"
          />
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <StatCard
            title="SLA compliance"
            value={
              data?.slaComplianceRate != null
                ? `${data.slaComplianceRate}%`
                : "—"
            }
            hint="Closed tickets resolved before SLA"
          />
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <StatCard
            title="Avg first response"
            value={
              data?.avgFirstResponseHours != null
                ? `${data.avgFirstResponseHours.toFixed(1)} h`
                : "—"
            }
          />
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <StatCard
            title="Avg resolution"
            value={
              data?.avgResolutionHours != null
                ? `${data.avgResolutionHours.toFixed(1)} h`
                : "—"
            }
          />
        </Col>
      </Row>
    </Space>
  );
}
