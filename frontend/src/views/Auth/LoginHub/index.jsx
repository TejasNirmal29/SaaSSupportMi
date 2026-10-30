import { useNavigate } from "react-router-dom";
import { Button, Flex, Typography } from "antd";
import {
  BankOutlined,
  CloudServerOutlined,
  SearchOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import Constants from "@constants";
import {
  AuthPage,
  AuthHeader,
  AuthFooter,
} from "@components/AuthLoginLayout";

const { Text } = Typography;

export default function LoginHub() {
  const navigate = useNavigate();

  return (
    <AuthPage maxWidth={400}>
      <AuthHeader title="Sign in" subtitle="Choose your login type" />

      <Flex vertical gap={12}>
        <Button
          type="primary"
          size="large"
          icon={<UserAddOutlined />}
          block
          style={{ height: 48, background: "#701a40", borderColor: "#701a40" }}
          onClick={() => navigate("/auth/signup")}
        >
          Create an account
        </Button>

        <Button
          type="primary"
          size="large"
          icon={<BankOutlined />}
          block
          style={{ height: 48 }}
          onClick={() => navigate(Constants.AuthPaths.ORG_LOGIN)}
        >
          Organization Login
        </Button>
        <Text className="auth-muted-text" style={{ fontSize: 12, textAlign: "center" }}>
          Sign in with organization slug, email, and password
        </Text>

        <Button
          size="large"
          icon={<CloudServerOutlined />}
          block
          style={{ height: 48, marginTop: 8 }}
          onClick={() => navigate(Constants.AuthPaths.PLATFORM_LOGIN)}
        >
          Super Admin
        </Button>
        <Text className="auth-muted-text" style={{ fontSize: 12, textAlign: "center" }}>
          Platform control panel — companies, plans, and operators
        </Text>

        <Button
          type="link"
          icon={<SearchOutlined />}
          block
          style={{ marginTop: 16 }}
          onClick={() => navigate(Constants.Paths.TRACK_TICKET)}
        >
          Track a ticket
        </Button>
      </Flex>

      <AuthFooter />
    </AuthPage>
  );
}
