// Inline customer create for EXTERNAL ticket flow (portal fields stay in DB only).
import { Modal, Form, Input, Button } from "antd";
import { useCreateCustomerQuickMutation } from "@redux/api/customerApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

export default function CustomerQuickCreateModal({ open, onClose, onCreated }) {
  const [form] = Form.useForm();
  const notify = useNotifier();
  const [createQuick, { isLoading }] = useCreateCustomerQuickMutation();

  const handleClose = () => {
    form.resetFields();
    onClose?.();
  };

  const onFinish = async (values) => {
    try {
      const res = await createQuick({
        companyName: values.companyName.trim(),
        pocName: values.pocName.trim(),
        pocPhone: values.pocPhone.trim(),
        pocEmail: values.pocEmail.trim().toLowerCase(),
        ...(values.city?.trim() && { city: values.city.trim() }),
      }).unwrap();

      const customer = res?.data ?? res;
      notify("success", {
        message: "Customer created",
        description: `${customer.companyName} is ready to use.`,
      });
      onCreated?.(customer.id, customer);
      handleClose();
    } catch (err) {
      notify("error", {
        message: "Could not create customer",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <Modal
      open={open}
      title="Quick create customer"
      onCancel={handleClose}
      footer={null}
      destroyOnClose
      width={480}
    >
      <Form form={form} layout="vertical" onFinish={onFinish} size="large">
        <Form.Item
          name="companyName"
          label="Company"
          rules={[{ required: true, message: "Required" }]}
        >
          <Input placeholder="Company name" />
        </Form.Item>
        <Form.Item
          name="pocName"
          label="Contact person"
          rules={[{ required: true, message: "Required" }]}
        >
          <Input placeholder="Full name" />
        </Form.Item>
        <Form.Item
          name="pocPhone"
          label="Phone"
          rules={[
            { required: true, message: "Required" },
            { pattern: /^[6-9]\d{9}$/, message: "Invalid 10-digit number" },
          ]}
        >
          <Input placeholder="9876543210" maxLength={10} />
        </Form.Item>
        <Form.Item
          name="pocEmail"
          label="Email"
          rules={[
            { required: true, message: "Required" },
            { type: "email", message: "Invalid email" },
          ]}
        >
          <Input placeholder="contact@company.com" />
        </Form.Item>
        <Form.Item name="city" label="City">
          <Input placeholder="Optional" />
        </Form.Item>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button onClick={handleClose}>Cancel</Button>
          <Button type="primary" htmlType="submit" loading={isLoading}>
            Create & select
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
