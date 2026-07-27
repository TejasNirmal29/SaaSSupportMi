import { useState } from "react";
import { Form, Input, Button } from "antd";
import { MailOutlined, ArrowLeftOutlined, BankOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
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
import {
  normalizeSlug,
  normalizeSlugInput,
  SLUG_HINT,
} from "@helpers/orgSlug";

export default function ForgotPassword() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [loading, setLoading] = useState(false);

  const onFinish = async (values) => {
    setLoading(true);
    try {
      await Services.forgotPassword({
        email: values.email.trim().toLowerCase(),
        orgSlug: normalizeSlug(values.orgSlug),
      });
      notify("success", {
        message: "Check your email",
        description:
          "If your account exists, a reset link has been sent to your email.",
      });
    } catch (err) {
      notify("error", {
        message: "Request failed",
        description: Helpers.errorHandler(err),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPage maxWidth={380}>
      <AuthHeader
        title="Forgot Password"
        subtitle="Enter your organization code and email to receive a reset link."
      />

      <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
        <Form.Item
          name="orgSlug"
          label="Organization slug"
          extra={SLUG_HINT}
          rules={[{ required: true, message: "Organization slug is required" }]}
          getValueFromEvent={(e) => normalizeSlugInput(e.target.value)}
        >
          <Input
            {...authInputProps}
            placeholder="e.g. acme-support"
            prefix={<BankOutlined />}
            autoComplete="organization"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </Form.Item>
        <Form.Item
          name="email"
          label="Email Address"
          rules={[
            { required: true, message: "Email is required" },
            { type: "email", message: "Please enter a valid email" },
          ]}
        >
          <Input
            {...authInputProps}
            placeholder="you@example.com"
            prefix={<MailOutlined />}
            autoComplete="email"
          />
        </Form.Item>

        <Button type="primary" htmlType="submit" block loading={loading}>
          Send Reset Link
        </Button>

        <Button
          type="link"
          block
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate(Constants.AuthPaths.LOGIN_HUB)}
          style={{ marginTop: 8 }}
        >
          Back to Sign In
        </Button>
      </Form>

      <AuthFooter />
    </AuthPage>
  );
}
