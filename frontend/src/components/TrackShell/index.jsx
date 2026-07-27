import { Flex, Typography } from "antd";
import Logo from "@components/Logo";
import { BRAND_PRIMARY as BRAND } from "@config/theme/tokens";

const { Text } = Typography;

/**
 * Public chrome modeled on CRMMI PortalShell — used for ticket tracking.
 */
export default function TrackShell({
  children,
  actions,
  centered = false,
  maxWidth = 1080,
}) {
  return (
    <div
      style={{
        minHeight: "100dvh",
        background:
          "linear-gradient(180deg, #faf7f9 0%, #f0f2f5 48%, #eef1f5 100%)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header
        style={{
          background: "#fff",
          borderBottom: "1px solid #e8ecf1",
          boxShadow: "0 1px 8px rgba(112, 26, 64, 0.06)",
        }}
      >
        <div
          style={{
            maxWidth,
            margin: "0 auto",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <Flex align="center" gap={12}>
            <Logo size="large" />
            <div>
              <Text strong style={{ display: "block", fontSize: 15, color: BRAND }}>
                Support MI
              </Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Ticket tracking
              </Text>
            </div>
          </Flex>
          {actions ? <Flex gap={8} wrap="wrap">{actions}</Flex> : null}
        </div>
        <div
          style={{
            height: 3,
            background: `linear-gradient(90deg, ${BRAND}, #9b2d6a)`,
          }}
        />
      </header>

      <main
        style={{
          flex: 1,
          maxWidth: centered ? 480 : maxWidth,
          width: "100%",
          margin: "0 auto",
          padding: centered ? "40px 16px" : "24px 16px 40px",
          boxSizing: "border-box",
        }}
      >
        {children}
      </main>

      <footer
        style={{
          textAlign: "center",
          padding: "20px 16px 28px",
          fontSize: 12,
          color: "#94a3b8",
        }}
      >
        © {new Date().getFullYear()}{" "}
        <a
          href="https://www.iravya.ai"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#64748b", textDecoration: "none" }}
        >
          Iravya
        </a>
        {" · "}
        Ticket tracking
      </footer>
    </div>
  );
}
