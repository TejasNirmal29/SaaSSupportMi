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
        background: "var(--header-surface)",
        padding: isMobile ? "20px 16px" : isTablet ? "18px 28px" : "24px 40px",
        borderBottom: "1px solid var(--border-color)",
        flexShrink: 0,
      }}
    >
      <Flex align="center" gap={isMobile ? 10 : 16} wrap="nowrap">
        {backPath ? (
          <Button
            type="text"
            shape="circle"
            icon={<ArrowLeftOutlined />}
            aria-label="Go back"
            onClick={() => navigate(backPath)}
            style={{
              color: "var(--primary, #701a40)",
              background: "var(--back-btn-bg, #f3f4f6)",
              minWidth: 44,
              width: 44,
              height: 44,
              flexShrink: 0,
            }}
          />
        ) : null}

        <Flex vertical style={{ flex: 1, minWidth: 0 }}>
          {roleTag ? (
            <Text
              style={{
                marginBottom: 3,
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
            level={isMobile ? 5 : isTablet ? 4 : 3}
            style={{
              color: "var(--primary)",
              margin: 0,
              fontWeight: 700,
              letterSpacing: "-0.5px",
              lineHeight: 1.2,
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
                color: "var(--text-secondary)",
                fontSize: isMobile ? 12 : 14,
                marginTop: 3,
                lineHeight: 1.4,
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
