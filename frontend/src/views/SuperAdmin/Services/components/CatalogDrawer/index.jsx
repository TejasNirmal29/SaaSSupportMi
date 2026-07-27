// src/pages/super-admin/catalog/components/CatalogDrawer.jsx
import { useEffect } from "react";
import {
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  Typography,
  Divider,
} from "antd";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

const { Text, Title } = Typography;

/**
 * Generic Add / Edit modal for all catalog tabs.
 *
 * Props:
 *   open              — boolean
 *   onClose           — () => void
 *   editRecord        — record to edit (null = add mode)
 *   title             — entity name e.g. "Product Category"
 *   fields            — array of field config (see shape below)
 *   useCreateMutation
 *   useUpdateMutation
 *   onSuccess         — optional () => void called after successful save
 *
 * Field config shape:
 *   {
 *     name:    string
 *     label:   string
 *     type?:   "text" | "number" | "select" | "textarea"   (default: "text")
 *     rules?:  AntD rule[]
 *     tooltip?: string
 *     options?: { value, label }[]   (for select)
 *     props?:  any extra props forwarded to the input
 *   }
 */
export default function CatalogDrawer({
  open,
  onClose,
  editRecord = null,
  title,
  fields = [],
  useCreateMutation,
  useUpdateMutation,
  onSuccess,
}) {
  const [form] = Form.useForm();
  const notify = useNotifier();
  const isEdit = !!(editRecord && (editRecord.id || editRecord._id));

  const [create, { isLoading: isCreating }] = useCreateMutation();
  const [update, { isLoading: isUpdating }] = useUpdateMutation();
  const isSaving = isCreating || isUpdating;

  // ── Sync form with record on open ──────────────────────────────────────────
  useEffect(() => {
    if (open && isEdit && editRecord) {
      const values = {};
      fields.forEach(({ name }) => {
        if (editRecord[name] !== undefined) values[name] = editRecord[name];
      });
      form.setFieldsValue(values);
    }
    if (!open) form.resetFields();
  }, [open, editRecord, isEdit, fields, form]);

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleFinish = async (values) => {
    try {
      if (isEdit) {
        const recordId = editRecord.id || editRecord._id;
        await update({ id: recordId, ...values }).unwrap();
        notify("success", {
          message: `${title}`,
          description: "The record has been updated.",
        });
      } else {
        await create(values).unwrap();
        notify("success", {
          message: `${title}`,
          description: "A new record has been created.",
        });
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      if (err?.data?.errors) {
        const { field, message: msg } = err.data.errors;
        if (field) {
          form.setFields([{ name: field, errors: [msg] }]);
          return;
        }
      }
      notify("error", {
        message: "Operation failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  // ── Field renderer ─────────────────────────────────────────────────────────
  const renderField = (field) => {
    switch (field.type) {
      case "number":
        return (
          <InputNumber
            min={0}
            style={{ width: "100%" }}
            {...(field.props ?? {})}
          />
        );
      case "select":
        return (
          <Select
            placeholder={`Select ${field.label}`}
            options={field.options ?? []}
            showSearch
            filterOption={(input, opt) =>
              (opt?.label ?? "").toLowerCase().includes(input.toLowerCase())
            }
            {...(field.props ?? {})}
          />
        );
      case "textarea":
        return (
          <Input.TextArea
            autoSize={{ minRows: 3, maxRows: 6 }}
            {...(field.props ?? {})}
          />
        );
      default:
        return <Input {...(field.props ?? {})} />;
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isEdit ? "Save Changes" : "Create"}
      cancelText="Cancel"
      okButtonProps={{ loading: isSaving, size: "middle" }}
      cancelButtonProps={{ disabled: isSaving, size: "middle" }}
      destroyOnClose
      maskClosable={!isSaving}
      width={480}
      styles={{
        header: { paddingBottom: 0, borderBottom: "none" },
        body: { paddingTop: 8, paddingBottom: 0 },
        footer: { borderTop: "1px solid #f0f0f0", paddingTop: 16 },
      }}
      title={
        <div style={{ paddingBottom: 4 }}>
          <Title level={5} style={{ margin: 0, fontWeight: 600 }}>
            {isEdit ? `Edit ${title}` : `New ${title}`}
          </Title>
          <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
            {isEdit
              ? `Update the details for this ${title.toLowerCase()}`
              : `Fill in the details to create a new ${title.toLowerCase()}`}
          </Text>
        </div>
      }
    >
      <Divider style={{ margin: "12px 0 20px" }} />

      <Form
        form={form}
        layout="vertical"
        onFinish={handleFinish}
        requiredMark={false}
        size="middle"
        disabled={isSaving}
      >
        {fields.map((field, idx) => (
          <Form.Item
            key={field.name}
            name={field.name}
            label={
              <Text strong style={{ fontSize: 13 }}>
                {field.label}
              </Text>
            }
            rules={field.rules ?? []}
            tooltip={field.tooltip}
            style={{ marginBottom: idx === fields.length - 1 ? 0 : 16 }}
          >
            {renderField(field)}
          </Form.Item>
        ))}
      </Form>
    </Modal>
  );
}
