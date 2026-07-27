import { Card, Descriptions, Spin, Tag, Typography } from "antd";
import { useParams } from "react-router-dom";
import dayjs from "dayjs";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";
import { useGetPlatformAuditQuery } from "@redux/api/platformApi";

const { Text, Paragraph } = Typography;

export default function PlatformAuditView() {
  const { id } = useParams();
  const { data, isLoading } = useGetPlatformAuditQuery(id);
  const row = data?.data;

  return (
    <AppLayout>
      <PageShell
        title="Audit detail"
        subtitle={row?.action?.replace(/_/g, " ") || "Log entry"}
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_AUDIT}
      >
        {isLoading ? (
          <Spin />
        ) : !row ? (
          <Text type="secondary">Not found</Text>
        ) : (
          <Card>
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Action">
                <Tag color="purple">{row.action}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="When">
                {dayjs(row.createdAt).format("DD MMM YYYY HH:mm:ss")}
              </Descriptions.Item>
              <Descriptions.Item label="Actor">
                {row.actorName} ({row.actorType})
              </Descriptions.Item>
              <Descriptions.Item label="Organization">
                {row.organization
                  ? `${row.organization.name} (${row.organization.slug})`
                  : "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Entity">
                {row.entityType} / {row.entityId}
              </Descriptions.Item>
              <Descriptions.Item label="IP">{row.ipAddress || "—"}</Descriptions.Item>
            </Descriptions>
            {row.detail && (
              <Paragraph style={{ marginTop: 16 }}>
                <Text strong>Detail</Text>
                <pre
                  style={{
                    marginTop: 8,
                    background: "#f8fafc",
                    padding: 12,
                    borderRadius: 8,
                    overflow: "auto",
                  }}
                >
                  {JSON.stringify(row.detail, null, 2)}
                </pre>
              </Paragraph>
            )}
          </Card>
        )}
      </PageShell>
    </AppLayout>
  );
}
