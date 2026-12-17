import { ArrowLeftOutlined } from "@ant-design/icons";
import { Button, Flex, Grid, Typography } from "antd";
import { useNavigate } from "react-router-dom";

const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

export default function PageHeader({
  title,
  subtitle,
  roleTag,
  backPath,
  extra,
}) {
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const isTablet = screens.md && !screens.lg;

  return (
    <Flex
      vertical
      style={{
        background: "var(--header-surface, #ffffff)",
        padding: isMobile ? "14px 16px" : isTablet ? "14px 28px" : "16px 40px",
        borderBottom: "1px solid var(--border-color, #e2e8f0)",
        boxShadow: "0 1px 4px rgba(15, 23, 42, 0.04)",
        flexShrink: 0,
      }}
    >
      <Flex align="center" gap={isMobile ? 10 : 14} wrap="nowrap">
        {backPath ? (
          <Button
            type="text"
            shape="circle"
            icon={<ArrowLeftOutlined style={{ fontSize: 15 }} />}
            aria-label="Go back"
            onClick={() => navigate(backPath)}
            style={{
              color: "#701a40",
              background: "#f59e0b",
              minWidth: 36,
              width: 36,
              height: 36,
              flexShrink: 0,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          />
        ) : null}

        <Flex vertical style={{ flex: 1, minWidth: 0 }}>
          {roleTag ? (
            <Text
              style={{
                marginBottom: 2,
                fontSize: 10,
                fontWeight: 700,
                color: "var(--text-muted)",
                letterSpacing: 1.5,
                textTransform: "uppercase",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {roleTag}
            </Text>
          ) : null}
          <Title
            level={isMobile ? 5 : 4}
            style={{
              color: "var(--text-primary, #0f172a)",
              margin: 0,
              fontWeight: 500,
              fontSize: isMobile ? 16 : 19,
              fontFamily: "Georgia, 'Times New Roman', serif",
              letterSpacing: "-0.2px",
              lineHeight: 1.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: isMobile ? "nowrap" : "normal",
            }}
          >
            {title}
          </Title>
          {subtitle ? (
            <Text
              style={{
                color: "var(--text-secondary, #64748b)",
                fontSize: isMobile ? 12 : 13,
                marginTop: 2,
                lineHeight: 1.35,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </Flex>

        {extra ? (
          <div style={{ flexShrink: 0, maxWidth: isMobile ? 160 : "unset" }}>
            {extra}
          </div>
        ) : null}
      </Flex>
    </Flex>
  );
}
