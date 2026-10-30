import { Card, Col, Progress, Row, Space, Tag, Typography } from "antd";
import { useGetOrgPlanQuery } from "@redux/api/orgPlanApi";

const { Text, Title } = Typography;

function usagePct(used, limit) {
  if (limit == null || limit <= 0) return null;
  return Math.min(100, Math.round((used / limit) * 100));
}

function UsageRow({ label, used, limit, unit = "" }) {
  const pct = usagePct(used, limit);
  const limitLabel = limit == null ? "Unlimited" : `${limit}${unit}`;
  return (
    <div style={{ marginBottom: 10 }}>
      <Space style={{ width: "100%", justifyContent: "space-between" }}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {label}
        </Text>
        <Text style={{ fontSize: 12 }}>
          {used ?? 0}
          {unit} / {limitLabel}
        </Text>
      </Space>
      {pct != null && (
        <Progress
          percent={pct}
          size="small"
          showInfo={false}
          strokeColor={pct >= 90 ? "#dc2626" : "#701a40"}
        />
      )}
    </div>
  );
}

/** Org plan quotas — shown on Settings, not Home. */
export default function PlanUsageCard() {
  const { data, isFetching } = useGetOrgPlanQuery();
  const snapshot = data?.data;
  if (!snapshot && !isFetching) return null;

  const { plan, usage } = snapshot ?? {};
  const limits = plan?.limits ?? {};

  return (
    <Card
      loading={isFetching}
      style={{ borderRadius: 12 }}
      title={
        <Space>
          <Title level={5} style={{ margin: 0 }}>
            Plan &amp; usage
          </Title>
          {plan?.code && <Tag color="blue">{plan.name ?? plan.code}</Tag>}
        </Space>
      }
      extra={
        plan?.supportTier ? (
          <Text type="secondary" style={{ fontSize: 12 }}>
            Support: {plan.supportTier}
          </Text>
        ) : null
      }
    >
      <Row gutter={[24, 8]}>
        <Col xs={24} md={12}>
          <UsageRow label="Users" used={usage?.agents} limit={limits.maxAgents} />
          <UsageRow
            label="Org admins"
            used={usage?.orgAdmins}
            limit={limits.maxOrgAdmins}
          />
          <UsageRow
            label="Customers"
            used={usage?.contacts}
            limit={limits.maxContacts}
          />
        </Col>
        <Col xs={24} md={12}>
          <UsageRow
            label="Tickets this month"
            used={usage?.ticketsThisMonth}
            limit={limits.maxTicketsMonth}
          />
          <UsageRow
            label="Storage"
            used={usage?.storageUsedMb}
            limit={limits.storageMb}
            unit=" MB"
          />
        </Col>
      </Row>
    </Card>
  );
}
