import { useEffect } from "react";
import { Button, Card, Flex, Typography } from "antd";
import {
  LoginOutlined,
  SearchOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import Constants from "@constants";
import { homePathForRole } from "@helpers/permissions";
import TrackShell from "@components/TrackShell";
import { BRAND_PRIMARY as BRAND } from "@config/theme/tokens";

const { Title, Text } = Typography;

/**
 * Public entry — authenticated users go home; guests can sign in or track a ticket.
 */
function Welcome() {
  const navigate = useNavigate();
  const { token, user } = useSelector((state) => state.auth);

  useEffect(() => {
    if (token) {
      navigate(homePathForRole(user?.role), { replace: true });
    }
  }, [token, user, navigate]);

  if (token) return null;

  return (
    <TrackShell centered maxWidth={480}>
      <Card
        style={{
          borderRadius: 14,
          boxShadow: "0 8px 32px rgba(112, 26, 64, 0.08)",
          border: "1px solid #e8ecf1",
        }}
        styles={{ body: { padding: "32px 28px 28px" } }}
      >
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <Title level={3} style={{ marginBottom: 6 }}>
            Support MI
          </Title>
          <Text type="secondary">
            Sign in to your workspace or track a ticket by ID
          </Text>
        </div>
        <Flex vertical gap={12}>
          <Button
            type="primary"
            size="large"
            icon={<UserAddOutlined />}
            block
            style={{ height: 48, background: BRAND, borderColor: BRAND }}
            onClick={() => navigate("/auth/signup")}
          >
            Choose a plan &amp; create account
          </Button>
          <Button
            type="primary"
            size="large"
            icon={<LoginOutlined />}
            block
            style={{ height: 48, background: BRAND, borderColor: BRAND }}
            onClick={() => navigate(Constants.AuthPaths.LOGIN_HUB)}
          >
            Sign in
          </Button>
          <Button
            size="large"
            icon={<SearchOutlined />}
            block
            style={{ height: 48 }}
            onClick={() => navigate(Constants.Paths.TRACK_TICKET)}
          >
            Track a ticket
          </Button>
        </Flex>
      </Card>
    </TrackShell>
  );
}

export default Welcome;
