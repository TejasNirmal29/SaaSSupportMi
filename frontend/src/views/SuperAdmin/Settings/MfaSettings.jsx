import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Form, Input, Modal, QRCode, Space, Spin, Tag, Typography, message } from "antd";
import { useDispatch, useSelector } from "react-redux";
import { completeLogin } from "@redux/features/auth/slice";
import { useGetSecurityStatusQuery } from "@redux/api/settingsApi";
import https from "@services/https";
import { showBackupCodes } from "@helpers/completeMfaLogin";
import MfaRecoveryRequests from "./MfaRecoveryRequests";

function errorText(error) {
  return error?.messages?.[0] || error?.message || "Request failed. Please try again.";
}

export default function MfaSettings() {
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const security = useGetSecurityStatusQuery();
  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [setup, setSetup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [setupForm] = Form.useForm();
  const [disableForm] = Form.useForm();
  const [backupForm] = Form.useForm();
  const [backupOpen, setBackupOpen] = useState(false);
  const pending = useRef(false);

  useEffect(() => () => {
    if (pending.current) void https.post("/auth/security/mfa/cancel", { setupId: pending.current }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!setup?.expiresAt) return;
    const timer = setTimeout(() => {
      pending.current = false;
      setSetup(null);
      setCode("");
      setError("Setup expired. Start again to generate a new QR code.");
      void https.post("/auth/security/mfa/cancel", { setupId: setup.setupId }).catch(() => {});
    }, Math.max(0, new Date(setup.expiresAt).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [setup]);

  function applyChange(result) {
    if (result.token) dispatch(completeLogin({ token: result.token, user }));
    void security.refetch();
  }

  async function start(values) {
    setBusy(true);
    setError("");
    try {
      const response = await https.post("/auth/security/mfa", { action: "setup", password: values.password });
      pending.current = response.data.setupId;
      setSetup(response.data);
      setCode("");
      setSetupOpen(false);
      setupForm.resetFields();
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const response = await https.post("/auth/security/mfa", { action: "enable", code, setupId: setup.setupId });
      pending.current = false;
      setSetup(null);
      setCode("");
      applyChange(response.data);
      message.success("Authenticator MFA enabled.");
      if (response.data.backupCodes?.length) await showBackupCodes(response.data.backupCodes);
    } catch (e) { setError(errorText(e)); setCode(""); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await https.post("/auth/security/mfa/cancel", { setupId: setup.setupId });
      pending.current = false;
      setSetup(null);
      setCode("");
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function disable(values) {
    setBusy(true);
    setError("");
    try {
      const response = await https.post("/auth/security/mfa", {
        action: "disable", password: values.password, code: values.code,
      });
      applyChange(response.data);
      setDisableOpen(false);
      disableForm.resetFields();
      message.success("Authenticator MFA disabled.");
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      message.success("Setup key copied.");
    } catch { message.error("Could not copy the setup key."); }
  }

  async function regenerate(values) {
    setBusy(true); setError("");
    try {
      const response = await https.post("/auth/security/mfa/backup-codes", values);
      setBackupOpen(false); backupForm.resetFields();
      await showBackupCodes(response.data.backupCodes);
    } catch (e) { setError(errorText(e)); backupForm.resetFields(); }
    finally { setBusy(false); }
  }

  const enabled = security.data?.data?.enabled;
  const canSetup = security.data?.data?.canSetup === true;
  const otpRules = [{ required: true, pattern: /^\d{6}$/, message: "Enter a six-digit code." }];
  return <Card className="settings-section settings-hub__panel" bordered={false}>
    <Typography.Title level={4}>MFA authentication</Typography.Title>
    {security.isLoading && <Spin />}
    {security.isError && <Alert type="error" message="Could not load MFA settings." action={<Button onClick={security.refetch}>Retry</Button>} />}
    {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
    {enabled !== undefined && <>
      <Tag color={enabled ? "green" : "default"}>{enabled ? "Enabled" : "Disabled"}</Tag>
      <Typography.Paragraph>Use a rotating code from an authenticator app when signing in.</Typography.Paragraph>
      {!setup && (enabled
        ? <Button danger onClick={() => { setError(""); setDisableOpen(true); }}>Disable MFA</Button>
        : canSetup ? <Button type="primary" onClick={() => { setError(""); setSetupOpen(true); }}>Set up authenticator</Button>
          : <Typography.Text type="secondary">Authenticator setup is unavailable on your current plan.</Typography.Text>)}
      {enabled && <div style={{ marginTop: 12 }}><Button onClick={() => { setError(""); setBackupOpen(true); }}>Regenerate backup codes</Button></div>}
    </>}
    {setup && <Card title="Set up your authenticator" style={{ marginTop: 16 }}>
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        <Typography.Text>Scan this QR code with your authenticator app.</Typography.Text>
        <div role="img" aria-label="Authenticator setup QR code" style={{ display: "inline-block", background: "#fff", padding: 16, width: "fit-content", maxWidth: "100%" }}>
          <QRCode aria-hidden="true" value={setup.uri} size={184} bordered={false} color="#000000" bgColor="#ffffff" />
        </div>
        <Typography.Text>Can’t scan it? Enter this setup key manually.</Typography.Text>
        <Space wrap><Typography.Text code copyable={false}>{setup.secret}</Typography.Text><Button onClick={copyKey}>Copy key</Button></Space>
        <label htmlFor="mfa-enable-code">Six-digit authenticator code</label>
        <Input id="mfa-enable-code" value={code} inputMode="numeric" autoComplete="one-time-code"
          maxLength={6} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 240 }} />
        <Space wrap>
          <Button type="primary" loading={busy} disabled={!/^\d{6}$/.test(code)} onClick={enable}>Verify and enable</Button>
          <Button disabled={busy} onClick={cancel}>Cancel setup</Button>
        </Space>
      </Space>
    </Card>}
    <Modal title="Confirm your password" open={setupOpen} onCancel={() => { setSetupOpen(false); setupForm.resetFields(); setError(""); }}
      onOk={() => setupForm.submit()} okText="Continue" confirmLoading={busy} cancelButtonProps={{ disabled: busy }} maskClosable={!busy} closable={!busy} keyboard={!busy}>
      <Typography.Paragraph>Enter your current password to start authenticator setup.</Typography.Paragraph>
      <Form name="mfa-setup" form={setupForm} layout="vertical" onFinish={start}>
        <Form.Item name="password" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
      </Form>
      {error && <Alert type="error" message={error} />}
    </Modal>
    <Modal title="Disable authenticator MFA" open={disableOpen}
      onCancel={() => { setDisableOpen(false); disableForm.resetFields(); setError(""); }}
      onOk={() => disableForm.submit()} okText="Disable MFA" okButtonProps={{ danger: true }}
      confirmLoading={busy} cancelButtonProps={{ disabled: busy }} maskClosable={!busy}>
      <Typography.Paragraph>Confirm your password and current authenticator code.</Typography.Paragraph>
      <Form name="mfa-disable" form={disableForm} layout="vertical" onFinish={disable}>
        <Form.Item name="password" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
        <Form.Item name="code" label="Authenticator code" rules={otpRules}><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></Form.Item>
      </Form>
      {error && <Alert type="error" message={error} />}
    </Modal>
    <Modal title="Regenerate MFA backup codes" open={backupOpen} onCancel={() => { setBackupOpen(false); backupForm.resetFields(); setError(""); }}
      onOk={() => backupForm.submit()} confirmLoading={busy} okText="Regenerate">
      <Typography.Paragraph>Existing backup codes will stop working. Confirm your password and authenticator code.</Typography.Paragraph>
      <Form form={backupForm} layout="vertical" onFinish={regenerate}>
        <Form.Item name="password" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
        <Form.Item name="code" label="Authenticator code" rules={otpRules}><Input inputMode="numeric" maxLength={6} autoComplete="one-time-code" /></Form.Item>
      </Form>
      {error && <Alert type="error" message={error} />}
    </Modal>
    {user?.role === "ORG_ADMIN" && user?.isSystemAdmin && <MfaRecoveryRequests />}
  </Card>;
}
