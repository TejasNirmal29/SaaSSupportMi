import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  useListSavedViewsQuery,
  useCreateSavedViewMutation,
  useDeleteSavedViewMutation,
} from "@redux/api/helpdeskApi";
import {
  BRAND,
  STATUS_OPTIONS,
  PRIORITY_OPTIONS,
  formatSavedViewFilters,
} from "@features/helpdesk/helpdeskUtils";
import { TICKET_LIST_PRESETS } from "@constants/tickets";

export default function HelpdeskSavedViewsTab() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const { data = [], isLoading } = useListSavedViewsQuery();
  const [createView, { isLoading: creating }] = useCreateSavedViewMutation();
  const [remove] = useDeleteSavedViewMutation();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const onCreate = async (values) => {
    try {
      const filters = {};
      if (values.preset) filters.preset = values.preset;
      if (values.status) filters.status = values.status;
      if (values.priority) filters.priority = values.priority;
      await createView({
        name: values.name.trim(),
        filters,
        isDefault: false,
      }).unwrap();
      notify("success", { message: "Saved view created" });
      setOpen(false);
      form.resetFields();
    } catch (err) {
      notify("error", { message: Helpers.errorHandler(err) });
    }
  };

  const onApply = (row) => {
    const f = row.filters || {};
    const qs = new URLSearchParams();
    if (f.preset) qs.set("preset", f.preset);
    if (f.status) qs.set("status", f.status);
    if (f.priority) qs.set("priority", f.priority);
    if (f.overdue && !f.preset) qs.set("overdue", "true");
    navigate(`/super-admin/tickets?${qs.toString()}`);
  };

  const onDelete = (row) => {
    Modal.confirm({
      title: `Delete “${row.name}”?`,
      okType: "danger",
      onOk: async () => {
        try {
          await remove(row.id).unwrap();
          notify("success", { message: "Saved view deleted" });
        } catch (err) {
          notify("error", { message: Helpers.errorHandler(err) });
        }
      },
    });
  };

  return (
    <Card
      style={{ borderRadius: 12 }}
      extra={
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setOpen(true)}
          style={{ background: BRAND, borderColor: BRAND }}
        >
          Create view
        </Button>
      }
    >
      <Table
        rowKey="id"
        loading={isLoading}
        dataSource={Array.isArray(data) ? data : []}
        pagination={false}
        columns={[
          {
            title: "Name",
            dataIndex: "name",
            render: (name, row) => (
              <Space>
                {name}
                {row.isDefault ? <Tag color="purple">Default</Tag> : null}
              </Space>
            ),
          },
          {
            title: "Filters",
            dataIndex: "filters",
            ellipsis: true,
            render: (f) => formatSavedViewFilters(f),
          },
          {
            title: "Actions",
            width: 200,
            render: (_, row) => (
              <Space>
                <Button size="small" onClick={() => onApply(row)}>
                  Apply
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => onDelete(row)}
                >
                  Delete
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        title="Create saved view"
        open={open}
        onCancel={() => setOpen(false)}
        okText="Save"
        onOk={() => form.submit()}
        confirmLoading={creating}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={onCreate}>
          <Form.Item
            name="name"
            label="Name"
            rules={[{ required: true, message: "Enter a name" }]}
          >
            <Input maxLength={80} placeholder="e.g. Open critical tickets" />
          </Form.Item>
          <Form.Item name="preset" label="Queue">
            <Select
              allowClear
              placeholder="Any"
              options={TICKET_LIST_PRESETS.filter((p) => p.value).map((p) => ({
                label: p.label,
                value: p.value,
              }))}
            />
          </Form.Item>
          <Form.Item name="status" label="Status">
            <Select allowClear options={STATUS_OPTIONS} placeholder="Any" />
          </Form.Item>
          <Form.Item name="priority" label="Priority">
            <Select allowClear options={PRIORITY_OPTIONS} placeholder="Any" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
