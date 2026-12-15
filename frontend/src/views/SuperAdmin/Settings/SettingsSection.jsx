import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, Spin, Typography } from "antd";
import { useLazyGetSecurityStatusQuery, useUpdateMfaMutation } from "@redux/api/settingsApi";
import DeviceSessions from "./DeviceSessions";
import { FaqPage, VideosPage } from "./HelpLibrary";
import ExpertPage from "./ExpertPage";
import FeedbackPage from "./FeedbackPage";

function AccountSection({ section }) {
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [uri, setUri] = useState("");
  const [form] = Form.useForm();
  const [getSecurity, security] = useLazyGetSecurityStatusQuery();
  const [updateMfa, update] = useUpdateMfaMutation();
  useEffect(() => { if (section === "mfa") getSecurity(); }, [section]);
  async function submit(values) {
    setError(""); setNotice("");
    try {
      const action = security.data?.data?.enabled ? "disable" : uri ? "enable" : "setup";
      const result = (await updateMfa({ ...values, action }).unwrap()).data;
      if (result.uri) setUri(result.uri);
      else { setUri(""); setNotice("Authentication settings updated."); await getSecurity(); }
      form.resetFields();
    } catch (e) { setError(e?.messages?.[0] || "Request failed."); }
  }
  const enabled = security.data?.data?.enabled;
  return <Card className="settings-section settings-hub__panel" bordered={false}>
    <Typography.Title level={4}>MFA authentication</Typography.Title>
    {error && <Alert type="error" showIcon message={error} />}
    {notice && <Alert type="success" showIcon message={notice} />}
    {section === "mfa" && security.isLoading && <Spin />}
    {section === "mfa" && security.isError && <Alert type="error" message="Could not load MFA settings." action={<Button onClick={getSecurity}>Retry</Button>} />}
    {section === "mfa" && uri && <Alert type="info" message="Add this key to your authenticator" description={<Typography.Text copyable>{new URL(uri).searchParams.get("secret")}</Typography.Text>} />}
    {security.data && <Form form={form} layout="vertical" onFinish={submit} style={{ marginTop: 20 }}>
      <Typography.Paragraph>{enabled ? "MFA is enabled." : "MFA is disabled. Set up an authenticator to protect your account."}</Typography.Paragraph>
      <Form.Item name="password" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
      {(enabled || uri) && <Form.Item name="code" label="Authenticator code" rules={[{ required: true, pattern: /^\d{6}$/ }]}><Input inputMode="numeric" maxLength={6} autoComplete="one-time-code" /></Form.Item>}
      <Button type="primary" htmlType="submit" loading={update.isLoading}>{enabled ? "Disable MFA" : uri ? "Enable MFA" : "Set up MFA"}</Button>
    </Form>}
  </Card>;
}

export default function SettingsSection({ section }) {
  if (section === "feedback") return <FeedbackPage />;
  if (section === "devices") return <DeviceSessions />;
  if (section === "faq") return <FaqPage />;
  if (section === "videos") return <VideosPage />;
  if (section === "expert") return <ExpertPage />;
  return <AccountSection key={section} section={section} />;
}
