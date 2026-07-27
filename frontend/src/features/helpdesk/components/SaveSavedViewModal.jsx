import React, { useEffect } from "react";
import { Form, Input, Modal, Switch } from "antd";

export default function SaveSavedViewModal({
  open,
  onCancel,
  onSubmit,
  loading,
  filterSummary,
  initialName = "",
  initialDefault = false,
}) {
  const [form] = Form.useForm();

  useEffect(() => {
    if (open) {
      form.setFieldsValue({ name: initialName, isDefault: initialDefault });
    } else {
      form.resetFields();
    }
  }, [open, initialName, initialDefault, form]);

  const handleFinish = async (values) => {
    await onSubmit({
      name: values.name.trim(),
      isDefault: Boolean(values.isDefault),
    });
  };

  return (
    <Modal
      title="Save ticket view"
      open={open}
      onCancel={onCancel}
      okText="Save view"
      onOk={() => form.submit()}
      confirmLoading={loading}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Form.Item
          name="name"
          label="View name"
          rules={[{ required: true, message: "Enter a name for this view" }]}
        >
          <Input placeholder="e.g. My open urgent tickets" maxLength={80} />
        </Form.Item>
        <Form.Item name="isDefault" label="Default view" valuePropName="checked">
          <Switch checkedChildren="Yes" unCheckedChildren="No" />
        </Form.Item>
        {filterSummary ? (
          <Form.Item label="Current filters">
            <Input.TextArea
              value={filterSummary}
              readOnly
              autoSize={{ minRows: 2, maxRows: 4 }}
            />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  );
}
