import { Flex, Typography, Tag, Avatar, Space } from "antd";
import {
  UserOutlined,
  PhoneOutlined,
  MailOutlined,
  EnvironmentOutlined,
} from "@ant-design/icons";
import { BRAND_PRIMARY as BRAND } from "@config/theme/tokens";
import TicketChannelTag from "./TicketChannelTag";
import { safeExternalUrl } from "@helpers/safeUrl";

const { Text } = Typography;

/**
 * Sidebar card: Customer (EXTERNAL) or Requester (INTERNAL).
 * @param {object} props
 * @param {object} props.ticket
 * @param {boolean} [props.showContact] — POC phone/email/map (admin)
 * @param {Function} props.SCard — local card wrapper from the page
 */
export default function TicketPartyCard({
  ticket,
  showContact = false,
  SCard,
}) {
  const isInternal = ticket?.channel === "INTERNAL";
  const requester =
    ticket?.requestedByUser?.name ||
    ticket?.createdByUser?.name ||
    "Internal staff";
  const customer = ticket?.customer;
  const mapUrl = safeExternalUrl(customer?.gmapLink);

  if (isInternal) {
    return (
      <SCard icon={<UserOutlined />} title="Requester">
        <Flex align="center" gap={12} style={{ margin: "10px 0 12px" }}>
          <Avatar
            size={44}
            style={{
              background: BRAND,
              flexShrink: 0,
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            {requester?.[0]?.toUpperCase() || "I"}
          </Avatar>
          <div>
            <Text strong style={{ display: "block", fontSize: 14 }}>
              {requester}
            </Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Internal request
            </Text>
            <div style={{ marginTop: 6 }}>
              <TicketChannelTag channel="INTERNAL" />
            </div>
          </div>
        </Flex>
      </SCard>
    );
  }

  const displayName = customer?.pocName || customer?.companyName || "—";
  const initial =
    (customer?.pocName || customer?.companyName)?.[0]?.toUpperCase() || "C";

  return (
    <SCard icon={<UserOutlined />} title="Customer">
      <Flex align="center" gap={12} style={{ margin: "10px 0 14px" }}>
        <Avatar
          size={44}
          style={{
            background: BRAND,
            flexShrink: 0,
            fontWeight: 700,
            fontSize: 16,
          }}
        >
          {initial}
        </Avatar>
        <div>
          <Text strong style={{ display: "block", fontSize: 14 }}>
            {displayName}
          </Text>
          {customer?.companyName && customer?.pocName && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {customer.companyName}
            </Text>
          )}
          {customer?.category && (
            <Tag
              color="blue"
              style={{ borderRadius: 20, fontSize: 10, marginTop: 4 }}
            >
              {customer.category.name}
            </Tag>
          )}
          <div style={{ marginTop: 6 }}>
            <TicketChannelTag channel="EXTERNAL" />
          </div>
        </div>
      </Flex>
      {showContact && (
        <Space direction="vertical" size={6} style={{ width: "100%" }}>
          {customer?.pocPhone && (
            <Flex align="center" gap={8}>
              <PhoneOutlined style={{ color: BRAND, fontSize: 12 }} />
              <Text style={{ fontSize: 13 }}>{customer.pocPhone}</Text>
            </Flex>
          )}
          {customer?.pocEmail && (
            <Flex align="center" gap={8}>
              <MailOutlined style={{ color: BRAND, fontSize: 12 }} />
              <Text style={{ fontSize: 13 }}>{customer.pocEmail}</Text>
            </Flex>
          )}
          {mapUrl && (
            <Flex align="center" gap={8}>
              <EnvironmentOutlined style={{ color: BRAND, fontSize: 12 }} />
              <a
                href={mapUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 13, color: BRAND }}
              >
                View on Map
              </a>
            </Flex>
          )}
        </Space>
      )}
    </SCard>
  );
}
