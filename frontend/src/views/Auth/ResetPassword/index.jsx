import { useState } from "react";
import { Form, Input, Button, Typography } from "antd";
import {
  LockOutlined,
  EyeInvisibleOutlined,
  EyeTwoTone,
} from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import Constants from "@constants";
import {
  AuthPage,
  AuthHeader,
  AuthFooter,
  authInputProps,
} from "@components/AuthLoginLayout";
import { useNotifier } from "@components/NotificationProvider";
import Services from "@services";
import Helpers from "@helpers/common";

const { Text } = Typography;

export default function ResetPassword() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const tokenFromUrl = searchParams.get("token") || "";
  const isInvitation = searchParams.get("flow") === "invite";

  const onFinish = async (values) => {
    if (!tokenFromUrl) {
      notify("error", {
        message: "Invalid reset link",
        description: "Open the reset link sent to your email and try again.",
      });
      return;
    }

    setLoading(true);
    try {
      await Services.resetPassword({ ...values, token: tokenFromUrl });
      notify("success", {
        message: isInvitation ? "Account activated" : "Password reset successful",
        description: "You can now sign in with your new password.",
      });
      navigate(Constants.AuthPaths.LOGIN_HUB);
    } catch (err) {
      notify("error", {
        message: "Reset failed",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPage maxWidth={420}>
      <AuthHeader
        title={isInvitation ? "Activate your account" : "Reset Password"}
        subtitle={isInvitation ? "Choose a password to activate your SupportMI account." : "Open the link from your email and choose a new strong password."}
      />

      {!!tokenFromUrl && (
        <Text style={{ color: "var(--color-success)", fontSize: 12, display: "block", marginBottom: 12 }}>
          Reset token detected from link
        </Text>
      )}
      {!tokenFromUrl && (
        <Text style={{ color: "var(--color-error)", fontSize: 12, display: "block", marginBottom: 12 }}>
          Missing token in URL. Please use the reset link from your email.
        </Text>
      )}

      <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
        <Form.Item
          name="password"
          label="New Password"
          rules={[
            { required: true, message: "New password is required" },
            { min: 8, message: "Minimum 8 characters" },
          ]}
        >
          <Input.Password
            {...authInputProps}
            placeholder="New password"
            prefix={<LockOutlined />}
            iconRender={(v) =>
              v ? (
                <EyeTwoTone twoToneColor="var(--primary)" />
              ) : (
                <EyeInvisibleOutlined />
              )
            }
          />
        </Form.Item>

        <Form.Item
          name="confirmPassword"
          label="Confirm New Password"
          dependencies={["password"]}
          rules={[
            { required: true, message: "Confirm password is required" },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue("password") === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error("Passwords do not match"));
              },
            }),
          ]}
        >
          <Input.Password
            {...authInputProps}
            placeholder="Confirm new password"
            prefix={<LockOutlined />}
            iconRender={(v) =>
              v ? (
                <EyeTwoTone twoToneColor="var(--primary)" />
              ) : (
                <EyeInvisibleOutlined />
              )
            }
          />
        </Form.Item>

        <Button
          type="primary"
          htmlType="submit"
          block
          loading={loading}
          disabled={!tokenFromUrl}
        >
          {isInvitation ? "Set password and activate" : "Reset Password"}
        </Button>
      </Form>

      <AuthFooter />
    </AuthPage>
  );
}
