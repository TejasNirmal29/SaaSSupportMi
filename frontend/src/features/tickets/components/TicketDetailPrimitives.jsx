import { Card, Flex, Typography } from "antd";
import {
  ToolOutlined,
  SafetyCertificateOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";

const { Text } = Typography;

export const TICKET_DETAIL_BRAND = "#701a40";

/** Label / value row used on ticket detail cards. */
export function TicketKV({ label, value }) {
  return (
    <Flex
      justify="space-between"
      align="center"
      style={{ padding: "7px 0", borderBottom: "1px solid #f5f5f5" }}
    >
      <Text style={{ fontSize: 12, color: "#9ca3af" }}>{label}</Text>
      <Text
        strong
        style={{
          fontSize: 13,
          color: "#1f2937",
          maxWidth: 200,
          textAlign: "right",
        }}
      >
        {value ?? (
          <Text type="secondary" italic style={{ fontWeight: 400 }}>
            —
          </Text>
        )}
      </Text>
    </Flex>
  );
}

/** Section card for ticket detail layout. */
export function TicketSectionCard({
  title,
  icon,
  children,
  extra,
  style,
  brand = TICKET_DETAIL_BRAND,
}) {
  return (
    <Card
      size="small"
      bordered={false}
      style={{
        borderRadius: 14,
        boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
        ...style,
      }}
      title={
        <Flex align="center" gap={8}>
          <span style={{ color: brand, fontSize: 14 }}>{icon}</span>
          <Text style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>
            {title}
          </Text>
        </Flex>
      }
      extra={extra}
    >
      {children}
    </Card>
  );
}

export function getTicketCreatorInfo(ticket) {
  if (ticket?.createdByUser) {
    return {
      name: ticket.createdByUser.name,
      role: "Staff",
      icon: <SafetyCertificateOutlined />,
    };
  }
  if (ticket?.requestedByUser) {
    return {
      name: ticket.requestedByUser.name,
      role: "Requester",
      icon: <ToolOutlined />,
    };
  }
  return { name: "System", role: "Auto", icon: <ClockCircleOutlined /> };
}

export function getTicketClosedBy(ticket, history) {
  if (ticket?.status !== "CLOSED") return null;
  const ev = [...(history ?? [])]
    .reverse()
    .find((h) => h.toStatus === "CLOSED");
  if (ev) return { name: ev.actorName, type: ev.actorType };
  return ticket.technician?.fullName
    ? { name: ticket.technician.fullName, type: "EMPLOYEE" }
    : { name: "Admin", type: "ORG_ADMIN" };
}
