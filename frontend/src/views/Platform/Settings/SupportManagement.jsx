import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, List, Select, Space, Switch, Typography, Popconfirm } from "antd";
import { useLazyGetSupportAdminResourcesQuery, useLazyGetSupportSubmissionsQuery,
  useSaveSupportResourceMutation, useDeleteSupportResourceMutation, useUpdateSupportSubmissionMutation } from "@redux/api/settingsApi";

export default function SupportManagement() {
  const [resources, setResources] = useState([]), [requests, setRequests] = useState([]);
  const [error, setError] = useState(""), [editing, setEditing] = useState(null), [loading, setLoading] = useState(false);
  const [form] = Form.useForm();
  const [getResources] = useLazyGetSupportAdminResourcesQuery();
  const [getRequests] = useLazyGetSupportSubmissionsQuery();
  const [saveResource] = useSaveSupportResourceMutation();
  const [deleteResource] = useDeleteSupportResourceMutation();
  const [updateRequest] = useUpdateSupportSubmissionMutation();
  async function load() {
    setLoading(true); setError("");
    try {
      const [a,b] = await Promise.all([getResources().unwrap(), getRequests().unwrap()]);
      setResources(a.data); setRequests(b.data);
    } catch(e) { setError(e.messages?.[0] || e.data?.messages?.[0] || "Unable to load support settings"); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  async function action(fn) {
    try { await fn(); await load(); } catch(e) { setError(e.messages?.[0] || e.data?.messages?.[0] || "Request failed"); }
  }
  return <Space direction="vertical" size="large" style={{ width: "100%" }}>
    {error && <Alert type="error" message={error} />}
    <Card title="Help resources">
      <Form form={form} layout="vertical" initialValues={{ kind: "faq", published: true }} onFinish={v => action(async () => {
        await saveResource({ ...v, id: editing || undefined }).unwrap();
        setEditing(null); form.resetFields();
      })}>
        <Form.Item name="kind" label="Type"><Select options={[{ value: "faq", label: "FAQ" }, { value: "video", label: "YouTube video" }]} /></Form.Item>
        <Form.Item name="title" label="Title" rules={[{ required: true, min: 2 }]}><Input /></Form.Item>
        <Form.Item name="content" label="Answer or YouTube URL" rules={[{ required: true }]}><Input.TextArea /></Form.Item>
        <Form.Item name="published" label="Published" valuePropName="checked"><Switch /></Form.Item>
        <Space><Button type="primary" htmlType="submit">{editing ? "Save" : "Create resource"}</Button>
          {editing && <Button onClick={() => { setEditing(null); form.resetFields(); }}>Cancel</Button>}</Space>
      </Form>
      <List loading={loading} dataSource={resources} renderItem={r => <List.Item actions={[
        <Button key="edit" onClick={() => { setEditing(r.id); form.setFieldsValue(r); }}>Edit</Button>,
        <Popconfirm key="delete" title="Delete resource?" onConfirm={() => action(() => deleteResource(r.id).unwrap())}><Button danger>Delete</Button></Popconfirm>
      ]}><List.Item.Meta title={r.title} description={r.kind + (r.published ? " · Published" : " · Draft")} /></List.Item>} />
    </Card>
    <Card title="Feedback and expert requests">
      <List loading={loading} dataSource={requests} renderItem={r => <List.Item>
        <List.Item.Meta title={r.subject} description={<><Typography.Paragraph>{r.details}</Typography.Paragraph>{r.kind} · {r.organizationId || "Platform"}</>} />
        <Select value={r.status} style={{ width: 130 }} options={["open","in_progress","closed"].map(value => ({ value, label: value }))} onChange={status => action(() => updateRequest({ id: r.id, status }).unwrap())} />
      </List.Item>} />
    </Card>
  </Space>;
}
