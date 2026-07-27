import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Form, Input, Button, Flex } from "antd";
import {
  UserOutlined,
  LockOutlined,
  EyeInvisibleOutlined,
  EyeTwoTone,
} from "@ant-design/icons";
import Constant from "@constants";
import {
  AuthPage,
  AuthHeader,
  AuthFooter,
  AuthLinkText,
  authInputProps,
} from "@components/AuthLoginLayout";
import { loginAsPlatformAdmin } from "@redux/features/auth/slice";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

export default function PlatformLogin() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const notify = useNotifier();
  const { loading, token, user } = useSelector((state) => state.auth);

  useEffect(() => {
    if (token && Helpers.hasRole(user, Constant.Role.PLATFORM_SUPER_ADMIN)) {
      navigate(Constant.Paths.PLATFORM_HOME, { replace: true });
    }
  }, [token, user, navigate]);

  const onFinish = async (values) => {
    try {
      const res = await dispatch(loginAsPlatformAdmin(values)).unwrap();
      notify("success", {
        message: "Access Granted",
        description: res.data?.greeting || "Welcome to the Platform Portal",
      });
      navigate(Constant.Paths.PLATFORM_HOME);
    } catch (err) {
      notify("error", {
        message: "Login Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <AuthPage maxWidth={360}>
      <AuthHeader
        title="Super Admin Login"
        subtitle="Access platform control panel"
      />

      <Form layout="vertical" onFinish={onFinish} requiredMark={false} autoComplete="on">
        <Form.Item
          name="email"
          label="Email"
          rules={[
            { required: true, message: "Email is required" },
            { type: "email", message: "Enter a valid email" },
          ]}
        >
          <Input
            {...authInputProps}
            prefix={<UserOutlined />}
            placeholder="admin@platform.com"
            autoComplete="username"
            autoFocus
          />
        </Form.Item>

        <Form.Item
          name="password"
          label="Password"
          rules={[{ required: true, message: "Password is required" }]}
        >
          <Input.Password
            {...authInputProps}
            prefix={<LockOutlined />}
            placeholder="Password"
            autoComplete="current-password"
            iconRender={(v) =>
              v ? (
                <EyeTwoTone twoToneColor="var(--primary)" />
              ) : (
                <EyeInvisibleOutlined />
              )
            }
          />
        </Form.Item>

        <Flex justify="end" style={{ marginTop: -8, marginBottom: 12 }}>
          <Button
            type="link"
            style={{ padding: 0 }}
            onClick={() => navigate(Constant.AuthPaths.FORGOT_PASSWORD)}
          >
            Forgot password?
          </Button>
        </Flex>

        <Button type="primary" htmlType="submit" block loading={loading} style={{ marginTop: 8 }}>
          Sign in
        </Button>

        <Flex vertical align="center" gap={4} style={{ marginTop: 16 }}>
          <AuthLinkText>
            <Button
              type="link"
              style={{ padding: 0 }}
              onClick={() => navigate(Constant.AuthPaths.LOGIN_HUB)}
            >
              ← Back to sign-in options
            </Button>
          </AuthLinkText>
          <AuthLinkText>
            Organization member?{" "}
            <Button
              type="link"
              style={{ padding: 0 }}
              onClick={() => navigate(Constant.AuthPaths.ORG_LOGIN)}
            >
              Organization sign in
            </Button>
          </AuthLinkText>
        </Flex>
      </Form>

      <AuthFooter />
    </AuthPage>
  );
}
