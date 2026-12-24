import { useMemo } from "react";
import {
  Alert,
  Card,
  Descriptions,
  Flex,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  ClockCircleOutlined,
  FileTextOutlined,
  GlobalOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useParams } from "react-router-dom";

import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useGetAuditLogQuery } from "@redux/api/auditApi";
import {
  ACTION_COLORS,
  ENTITY_COLORS,
  ACTOR_COLORS,
  detailEntries,
  formatAction,
  formatActorType,
  formatDateTime,
  formatEntityType,
} from "./formatters";

const { Text, Paragraph } = Typography;

export default function AuditTrailView() {
  const { id } = useParams();
  const { data, isLoading, isFetching, error } = useGetAuditLogQuery(id, {
    skip: !id,
  });

  const auditLog = data?.data;
  const parsedDetailEntries = useMemo(
    () => detailEntries(auditLog?.detail),
    [auditLog],
  );

  return (
    <AppLayout>
      <PageShell
        title="Audit Log View"
        subtitle="Read-only audit event details"
        roleTag="Super Admin"
        backPath="/super-admin/audit-trail"
      >
        {error ? (
          <Alert
            type="error"
            showIcon
            message="Unable to load audit log"
            description="The record may not exist or you may not have access."
          />
        ) : (
          <Flex vertical gap={16}>
            <Card
              style={{ borderRadius: 18 }}
              styles={{ body: { padding: 20 } }}
            >
              {isLoading || isFetching ? (
                <Skeleton active paragraph={{ rows: 5 }} />
              ) : (
                <Flex vertical gap={16}>
                  <Flex justify="space-between" align="center" wrap gap={12}>
                    <div>
                      <Text
                        type="secondary"
                        style={{ fontSize: 12, display: "block" }}
                      >
                        Audit action
                      </Text>
                      <Tag
                        color={ACTION_COLORS[auditLog?.action] || "default"}
                        style={{ marginTop: 4 }}
                      >
                        {formatAction(auditLog?.action, auditLog?.entityType)}
                      </Tag>
                    </div>
                    <Space wrap>
                      <Tag
                        icon={<FileTextOutlined />}
                        color={ENTITY_COLORS[auditLog?.entityType] || "default"}
                      >
                        {formatEntityType(auditLog?.entityType)}
                      </Tag>
                      <Tag
                        icon={<UserOutlined />}
                        color={ACTOR_COLORS[auditLog?.actorType] || "default"}
                      >
                        {formatActorType(auditLog?.actorType)}
                      </Tag>
                      <Tag icon={<GlobalOutlined />} color="cyan">
                        {auditLog?.ipAddress || "—"}
                      </Tag>
                    </Space>
                  </Flex>

                  <Descriptions
                    bordered
                    column={{ xs: 1, sm: 2, md: 2 }}
                    size="small"
                  >
                    <Descriptions.Item label="Audit Log ID">
                      <Text copyable style={{ wordBreak: "break-all" }}>
                        {auditLog?.id || "—"}
                      </Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Action">
                      {formatAction(auditLog?.action, auditLog?.entityType)}
                    </Descriptions.Item>
                    <Descriptions.Item label="Entity Type">
                      {formatEntityType(auditLog?.entityType)}
                    </Descriptions.Item>
                    <Descriptions.Item label="Entity ID">
                      <Text copyable style={{ wordBreak: "break-all" }}>
                        {auditLog?.entityId}
                      </Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Actor Type">
                      {formatActorType(auditLog?.actorType)}
                    </Descriptions.Item>
                    <Descriptions.Item label="Reference">
                      {auditLog?.ticket?.ticketNo || "—"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Actor Name">
                      {auditLog?.actorName || "—"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Created At">
                      <Space size={6}>
                        <ClockCircleOutlined />
                        {formatDateTime(auditLog?.createdAt)}
                      </Space>
                    </Descriptions.Item>
                    <Descriptions.Item label="Performer (User)">
                      {auditLog?.performedByUser?.name || "Not linked"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Performer (User)">
                      {auditLog?.performedByTech?.fullName || "Not linked"}
                    </Descriptions.Item>
                  </Descriptions>
                </Flex>
              )}
            </Card>

            <Card
              title="Detail Payload"
              style={{ borderRadius: 18 }}
              styles={{ body: { padding: 20 } }}
            >
              {parsedDetailEntries.length === 0 ? (
                <Text type="secondary">
                  No additional detail fields available.
                </Text>
              ) : (
                <Flex vertical gap={10}>
                  {parsedDetailEntries.map((entry) => (
                    <div
                      key={entry.key}
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: 12,
                        padding: "10px 12px",
                        background: "#fafcff",
                      }}
                    >
                      <Text
                        type="secondary"
                        style={{ display: "block", fontSize: 12 }}
                      >
                        {entry.label}
                      </Text>
                      <Paragraph
                        copyable
                        style={{
                          marginBottom: 0,
                          marginTop: 4,
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                          fontFamily:
                            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                          fontSize: 12,
                          lineHeight: 1.7,
                        }}
                      >
                        {entry.value}
                      </Paragraph>
                    </div>
                  ))}
                </Flex>
              )}
            </Card>

            <Card
              title="Raw JSON (Debug)"
              style={{ borderRadius: 18 }}
              styles={{ body: { padding: 20 } }}
            >
              <Paragraph
                copyable
                style={{
                  marginBottom: 0,
                  whiteSpace: "pre-wrap",
                  fontFamily:
                    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  fontSize: 12,
                  lineHeight: 1.8,
                }}
              >
                {JSON.stringify(auditLog ?? {}, null, 2)}
              </Paragraph>
            </Card>
          </Flex>
        )}
      </PageShell>
    </AppLayout>
  );
}
