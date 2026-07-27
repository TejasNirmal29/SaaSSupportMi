import { Card, Flex, Typography } from "antd";
import Logo from "@components/Logo";

const { Text, Title } = Typography;

export function AuthPage({ children, maxWidth = 400 }) {
  return (
    <Flex
      align="center"
      justify="center"
      className="auth-page"
      style={{
        height: "100dvh",
        padding: 16,
        overflow: "hidden",
      }}
    >
      <Card
        variant="borderless"
        className="auth-card"
        style={{ width: "100%", maxWidth }}
        styles={{ body: { padding: "32px 28px" } }}
      >
        {children}
      </Card>
    </Flex>
  );
}

export function AuthHeader({ title, subtitle }) {
  return (
    <Flex vertical align="center" className="auth-header" style={{ marginBottom: 24 }}>
      <Logo size="large" />
      <Title level={3} className="auth-title" style={{ marginBottom: 0, marginTop: 12 }}>
        {title}
      </Title>
      {subtitle && (
        <Text className="auth-subtitle" style={{ fontSize: 13, marginTop: 4, textAlign: "center" }}>
          {subtitle}
        </Text>
      )}
    </Flex>
  );
}

export function AuthFooter({ children }) {
  return (
    <Flex justify="center" className="auth-footer" style={{ marginTop: 24 }}>
      {children ?? (
        <Text className="auth-footer-text" style={{ fontSize: 11 }}>
          Powered by <span className="auth-brand">Iravya</span>
        </Text>
      )}
    </Flex>
  );
}

export function AuthLinkText({ children }) {
  return (
    <Text className="auth-muted-text" style={{ fontSize: 12 }}>
      {children}
    </Text>
  );
}

export const authInputProps = {
  size: "large",
  className: "auth-input",
  style: { height: 48 },
};

export default AuthPage;
