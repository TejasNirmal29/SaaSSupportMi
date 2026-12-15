import { useState } from "react";
import { Button, Form, Input, Modal, Select, Space, Switch, Tag } from "antd";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { message } from "@components/NotificationProvider";
import ListPageLayout from "@components/ui/ListPageLayout";
import DataTable from "@components/DataTable";
import Constants from "@constants";
import {
  useGetVendorsQuery,
  useCreateVendorMutation,
  useUpdateVendorMutation,
  useDeactivateVendorMutation,
} from "../../../redux/api/vendorApi";

export default function VendorsPage() {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();

  const { data: vendorsRes, isLoading } = useGetVendorsQuery({ search: search || undefined });
  const [createVendor, { isLoading: creating }] = useCreateVendorMutation();
  const [updateVendor, { isLoading: updating }] = useUpdateVendorMutation();
  const [deactivateVendor] = useDeactivateVendorMutation();

  const vendors = vendorsRes?.data || [];

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ isActive: true });
    setModalOpen(true);
  };

  const openEdit = (record) => {
    setEditing(record);
    form.setFieldsValue({
      ...record,
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editing) {
        await updateVendor({ id: editing.id, ...values }).unwrap();
        message.success("Vendor updated");
      } else {
        await createVendor(values).unwrap();
        message.success("Vendor created");
      }
      setModalOpen(false);
    } catch (err) {
      message.error(err?.data?.message || "Failed to save vendor");
    }
  };

  const columns = [
    { title: "Code", dataIndex: "code", key: "code", width: 120 },
    { title: "Vendor Name", dataIndex: "name", key: "name" },
    { title: "Contact Person", dataIndex: "contactPerson", key: "contactPerson" },
    { title: "Email", dataIndex: "email", key: "email" },
    { title: "Phone", dataIndex: "phone", key: "phone" },
    {
      title: "Status",
      dataIndex: "isActive",
      key: "isActive",
      render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Active" : "Inactive"}</Tag>,
    },
    {
      title: "Actions",
      key: "actions",
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => openEdit(record)}>Edit</Button>
          {record.isActive && (
            <Button
              size="small"
              danger
              onClick={async () => {
                await deactivateVendor(record.id).unwrap();
                message.success("Vendor deactivated");
              }}
            >
              Deactivate
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <ListPageLayout
      title="External Vendors"
      subtitle="Manage organization-wide external vendors and authorized contacts"
      backPath={Constants.Paths.SUPER_ADMIN_HOME}
      roleTag="Vendor Master"
      isLoading={isLoading && vendors.length === 0}
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          Add Vendor
        </Button>
      }
      filters={
        <Input
          allowClear
          placeholder="Search vendors..."
          prefix={<SearchOutlined />}
          style={{ width: 300, maxWidth: "100%" }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      }
    >
      <DataTable rowKey="id" loading={isLoading} columns={columns} dataSource={vendors} />

      <Modal
        title={editing ? "Edit Vendor" : "Add External Vendor"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        confirmLoading={creating || updating}
        width={640}
      >
        <Form form={form} layout="vertical">
          <Space style={{ width: "100%" }} size="middle">
            <Form.Item name="name" label="Vendor Name" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item name="code" label="Vendor Code" rules={[{ required: true }]} style={{ width: 180 }}>
              <Input placeholder="e.g. VND-001" />
            </Form.Item>
          </Space>
          <Space style={{ width: "100%" }} size="middle">
            <Form.Item name="contactPerson" label="Contact Person" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item name="email" label="Primary Email" rules={[{ required: true, type: "email" }]} style={{ flex: 1 }}>
              <Input />
            </Form.Item>
          </Space>
          <Form.Item name="additionalEmails" label="Additional Authorized Emails">
            <Select mode="tags" showSearch placeholder="Add authorized emails" />
          </Form.Item>
          <Space style={{ width: "100%" }} size="middle">
            <Form.Item name="phone" label="Phone" style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item name="isActive" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
          <Form.Item name="serviceCategories" label="Service Categories">
            <Select mode="tags" showSearch placeholder="e.g. HVAC, Electrical, CCTV" />
          </Form.Item>
          <Form.Item name="address" label="Address">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </ListPageLayout>
  );
}
