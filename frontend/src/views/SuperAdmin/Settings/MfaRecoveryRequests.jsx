import { useEffect, useState } from "react";
import { Alert, Button, Card, Checkbox, Form, Input, List, Modal, Space, Typography } from "antd";
import https from "@services/https";

export default function MfaRecoveryRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  async function load() {
    setLoading(true); setError("");
    try { setRequests((await https.get("/auth/security/mfa-recovery/requests")).data); }
    catch (e) { setError(e.messages?.[0] || "Could not load recovery requests."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  async function approve(values) {
    setBusy(true); setError("");
    try {
      await https.post(`/auth/security/mfa-recovery/requests/${selected.id}/approve`, { ...values, identityVerified: true });
      setSelected(null); form.resetFields(); await load();
    } catch (e) { setError(e.messages?.[0] || "Approval failed."); form.resetFields(["password", "code"]); }
    finally { setBusy(false); }
  }
  return <Card title="MFA recovery requests" style={{ marginTop: 16 }}>
    <Typography.Paragraph>Verify the requester’s identity through your approved independent process before approving a reset.</Typography.Paragraph>
    {error && <Alert type="error" message={error} />}
    <List loading={loading} dataSource={requests} locale={{ emptyText: "No pending recovery requests" }}
      renderItem={r => <List.Item actions={[<Button key="review" onClick={() => { setError(""); setSelected(r); }}>Review</Button>]}>
        <List.Item.Meta title={r.user.name} description={r.user.email} />
      </List.Item>} />
    <Modal title="Approve MFA reset" open={Boolean(selected)} onCancel={() => { setSelected(null); form.resetFields(); setError(""); }}
      onOk={() => form.submit()} confirmLoading={busy} okText="Approve reset" okButtonProps={{ danger: true }} maskClosable={!busy}>
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text>{selected?.user?.name} · {selected?.user?.email}</Typography.Text>
        {error && <Alert type="error" message={error} />}
        <Form form={form} layout="vertical" onFinish={approve}>
          <Form.Item name="verificationRef" label="Identity verification reference" rules={[{ required: true, min: 4, max: 100 }]}>
            <Input placeholder="Approved case reference, without personal documents" /></Form.Item>
          <Form.Item name="identityVerified" valuePropName="checked" rules={[{ validator: (_, v) => v ? Promise.resolve() : Promise.reject(Error("Confirm verification")) }]}>
            <Checkbox>I independently verified this person’s identity.</Checkbox></Form.Item>
          <Form.Item name="password" label="Your current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
          <Form.Item name="code" label="Your authenticator code" rules={[{ required: true, pattern: /^\d{6}$/ }]}><Input inputMode="numeric" maxLength={6} autoComplete="one-time-code" /></Form.Item>
        </Form>
      </Space>
    </Modal>
  </Card>;
}
