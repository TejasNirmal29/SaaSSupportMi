import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Card, Form, Input, Modal, Popconfirm, Space, Spin, Tag, Typography } from "antd";
import { DesktopOutlined, LaptopOutlined, MobileOutlined, LogoutOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import { logout } from "@redux/features/auth/slice";
import { useGetDeviceSessionsQuery, useGetSecurityStatusQuery, useRevokeDeviceSessionMutation, useLogoutAllDevicesMutation } from "@redux/api/settingsApi";
import "./settingsDetails.css";

const errorText = e => e?.messages?.[0] || e?.data?.messages?.[0] || e?.message || "Request failed";
function identifyDevice(agent = "") {
  const ua = agent || "";
  const browser = /Edg\//.test(ua) ? "Microsoft Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Google Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const platform = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown device";
  const Icon = /Mobile|Android|iPhone|iPad|iPod/i.test(ua) ? MobileOutlined : /Windows|Mac OS X|Linux/.test(ua) ? LaptopOutlined : DesktopOutlined;
  return { title: browser + " on " + platform, Icon };
}
const date = value => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Unknown";

export default function DeviceSessions() {
  const dispatch = useDispatch(), navigate = useNavigate();
  const sessions = useGetDeviceSessionsQuery(), security = useGetSecurityStatusQuery();
  const [revoke, revokeState] = useRevokeDeviceSessionMutation();
  const [logoutAll, allState] = useLogoutAllDevicesMutation();
  const [open, setOpen] = useState(false), [error, setError] = useState(""), [modalError, setModalError] = useState(""), [notice, setNotice] = useState("");
  const [form] = Form.useForm();
  const finishLogout = () => { dispatch(logout()); navigate("/auth/login", { replace: true }); };
  const close = () => { setOpen(false); setModalError(""); form.resetFields(); };
  async function signOut(session) {
    setError(""); setNotice("");
    try {
      await revoke(session.id).unwrap();
      if (session.current) finishLogout();
      else { setNotice("Device signed out."); await sessions.refetch(); }
    } catch (e) { setError(errorText(e)); }
  }
  async function confirmAll(values) {
    setModalError("");
    try { await logoutAll(values).unwrap(); close(); finishLogout(); }
    catch (e) { setModalError(errorText(e)); }
  }
  const items = sessions.data?.data || [];
  return <Card className="settings-section settings-hub__panel settings-details" bordered={false}>
    <div className="settings-details__heading">
      <div><Typography.Title level={4}>Devices &amp; Sessions</Typography.Title>
        <Typography.Text type="secondary">Review where your account is signed in and end sessions you no longer use.</Typography.Text></div>
      <Button danger icon={<LogoutOutlined />} disabled={!items.length || !security.data || sessions.isFetching} onClick={() => { setModalError(""); setOpen(true); }}>Log out all devices</Button>
    </div>
    {notice && <Alert type="success" showIcon message={notice} />}
    {(error || sessions.isError || security.isError) && <Alert type="error" showIcon message={error || "Could not load security settings."} action={<Button onClick={() => { setError(""); sessions.refetch(); security.refetch(); }}>Retry</Button>} />}
    {sessions.isLoading && <Spin />}
    {!sessions.isLoading && !sessions.isError && !items.length && <Typography.Text type="secondary">No active device sessions found.</Typography.Text>}
    <div className="settings-details__stack">{items.map(session => {
      const { title, Icon } = identifyDevice(session.userAgent);
      return <article className="settings-details__device" key={session.id}>
        <div className="settings-details__device-info"><span className="settings-details__icon"><Icon /></span>
          <div><Space wrap><Typography.Text strong>{title}</Typography.Text>{session.current && <Tag color="success">This device</Tag>}</Space>
            <div className="settings-details__muted">{session.ipAddress && <>IP {session.ipAddress} · </>}Last active {date(session.lastSeenAt || session.createdAt)}</div>
            <div className="settings-details__muted">Signed in {date(session.createdAt)}</div>
          </div>
        </div>
        <Popconfirm title={session.current ? "Sign out this device?" : "Sign out this session?"} description={session.current ? "You will need to sign in again." : "This device will lose access to your account."} okText="Sign out" onConfirm={() => signOut(session)}>
          <Button type="text" danger disabled={revokeState.isLoading} icon={<LogoutOutlined />}>{session.current ? "Sign out this device" : "Sign out"}</Button>
        </Popconfirm>
      </article>;
    })}</div>
    <Typography.Paragraph type="secondary" className="settings-details__note"><SafetyCertificateOutlined /> Sessions expire automatically. Device names are based on the browser information provided at sign-in.</Typography.Paragraph>
    <Modal title="Log out all devices?" open={open} onCancel={close} footer={null} destroyOnClose>
      <Typography.Paragraph>This ends every active sign-in, including this device. You will need to sign in again.</Typography.Paragraph>
      {modalError && <Alert type="error" showIcon message={modalError} style={{ marginBottom: 16 }} />}
      <Form form={form} layout="vertical" onFinish={confirmAll}>
        <Form.Item name="password" label="Confirm your password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
        {security.data?.data?.enabled && <Form.Item name="code" label="Authenticator code" rules={[{ required: true, pattern: /^\d{6}$/, message: "Enter a six-digit code" }]}><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></Form.Item>}
        <Space><Button onClick={close}>Cancel</Button><Button type="primary" danger htmlType="submit" loading={allState.isLoading}>Log out all devices</Button></Space>
      </Form>
    </Modal>
  </Card>;
}
