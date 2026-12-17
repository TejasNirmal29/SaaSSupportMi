import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, Space, Spin, Tag, Typography, message } from "antd";
import { MailOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import https from "@services/https";

const errorText = error => error?.messages?.[0] || "Request failed. Please try again.";

export default function RecoveryAccount() {
  const [status, setStatus] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [form] = Form.useForm();
  const [codeForm] = Form.useForm();

  async function load() {
    setLoading(true);
    setLoadError("");
    try { setStatus((await https.get("/auth/security/recovery")).data); }
    catch (e) { setLoadError(errorText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!challenge) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((challenge.resendAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  function cancel() {
    setEditing(false); setChallenge(null); setError("");
    form.resetFields(); codeForm.resetFields();
  }
  function start() {
    form.resetFields();
    form.setFieldsValue({ email: status?.recoveryEmail || "" });
    setEditing(true); setError("");
  }
  async function request(values) {
    setBusy(true); setError("");
    try {
      const response = await https.post("/auth/security/recovery/request", values);
      setChallenge({ id: response.data.challengeId, email: values.email,
        resendAt: Date.now() + response.data.resendAfterSeconds * 1000 });
      form.resetFields(["password", "mfaCode"]);
      codeForm.resetFields();
      message.success("Verification code sent.");
    } catch (e) { setError(errorText(e)); form.resetFields(["password", "mfaCode"]); }
    finally { setBusy(false); }
  }
  async function verify(values) {
    setBusy(true); setError("");
    try {
      await https.post("/auth/security/recovery/verify", { challengeId: challenge.id, code: values.code });
      cancel(); message.success("Recovery email verified."); await load();
    } catch (e) { setError(errorText(e)); codeForm.resetFields(); }
    finally { setBusy(false); }
  }

  if (loading) return <Spin tip="Loading recovery settings…"><div style={{ minHeight: 120 }} /></Spin>;
  if (loadError) return <Alert type="error" showIcon message={loadError} action={<Button onClick={load}>Retry</Button>} />;
  return <div>
    <Typography.Title level={4}>Recover your account</Typography.Title>
    <Typography.Paragraph type="secondary">Verify a separate email address to receive password reset links if you lose access to your login email.</Typography.Paragraph>
    {status?.adminReminder && !status.verified && <Alert type="warning" showIcon style={{ marginBottom: 16 }}
      message="Administrator recovery setup required" description="Your organization requires administrators to verify a recovery email. You can continue using your account while you complete setup." />}
    <Card style={{ maxWidth: 640 }} title={<Space><MailOutlined /> Recovery Email
      <Tag color={status?.verified ? "green" : "orange"}>{status?.verified ? "Verified" : "Not verified"}</Tag></Space>}>
      <Typography.Paragraph type="secondary">Use an address different from your primary email ({status?.primaryEmail}).</Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {!editing ? <Space direction="vertical">
        {status?.verified && <Typography.Text strong>{status.recoveryEmail}</Typography.Text>}
        <Button type="primary" onClick={start}>{status?.verified ? "Change recovery email" : "Set recovery email"}</Button>
      </Space> : challenge ? <>
        <Typography.Paragraph>Enter the six-digit code sent to {challenge.email}.</Typography.Paragraph>
        <Form form={codeForm} layout="vertical" onFinish={verify}>
          <Form.Item name="code" label="Verification code" rules={[{ required: true, pattern: /^\d{6}$/, message: "Enter six digits" }]}>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
          </Form.Item>
          <Space wrap>
            <Button type="primary" htmlType="submit" loading={busy}>Verify and save</Button>
            <Button disabled={remaining > 0 || busy} onClick={() => { setChallenge(null); setError(""); }}>
              {remaining > 0 ? `Resend in ${remaining}s` : "Request another code"}</Button>
            <Button onClick={() => { setChallenge(null); setError(""); codeForm.resetFields(); }}>Change address</Button>
            <Button onClick={cancel}>Cancel</Button>
          </Space>
        </Form>
      </> : <Form form={form} layout="vertical" onFinish={request}>
        <Form.Item name="email" label="Recovery email address" rules={[{ required: true, type: "email" },
          { validator: (_, value) => !value || value.trim().toLowerCase() !== status?.primaryEmail?.toLowerCase()
            ? Promise.resolve() : Promise.reject(new Error("Use a different email from your login email")) }]}>
          <Input type="email" autoComplete="email" />
        </Form.Item>
        <Form.Item name="password" label="Confirm your password" rules={[{ required: true }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        {status?.mfaEnabled && <Form.Item name="mfaCode" label="Authenticator code" rules={[{ required: true, pattern: /^\d{6}$/, message: "Enter six digits" }]}>
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
        </Form.Item>}
        <Space wrap><Button type="primary" htmlType="submit" loading={busy}>Send verification code</Button>
          <Button onClick={cancel}>Cancel</Button></Space>
      </Form>}
    </Card>
    <Card style={{ maxWidth: 640, marginTop: 16 }}>
      <Typography.Text strong><SafetyCertificateOutlined /> How does account recovery work?</Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
        Enter your login or verified recovery email on Forgot Password to receive a reset link. Security alerts also go to your verified recovery address. Resetting your password keeps MFA enabled. If you lose your authenticator, use a saved backup code or request administrator identity verification from the sign-in screen.
      </Typography.Paragraph>
    </Card>
  </div>;
}
