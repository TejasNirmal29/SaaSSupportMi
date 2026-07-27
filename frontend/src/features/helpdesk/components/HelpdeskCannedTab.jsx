import { useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
} from "antd";
import { PlusOutlined } from "@ant-design/icons";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  useListCannedResponsesQuery,
  useCreateCannedResponseMutation,
  useUpdateCannedResponseMutation,
  useDeleteCannedResponseMutation,
} from "@redux/api/helpdeskApi";
import { BRAND } from "@features/helpdesk/helpdeskUtils";

export default function HelpdeskCannedTab({ canManage }) {
  const notify = useNotifier();
  const { data = [], isLoading } = useListCannedResponsesQuery();
  const [create, { isLoading: creating }] = useCreateCannedResponseMutation();
  const [update, { isLoading: updating }] = useUpdateCannedResponseMutation();
  const [remove] = useDeleteCannedResponseMutation();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    form.setFieldsValue({ title: row.title, body: row.body });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    try {
      const payload = {
        title: values.title.trim(),
        body: values.body.trim(),
      };
      if (editing) {
        await update({ id: editing.id, ...payload }).unwrap();
        notify("success", { message: "Canned response updated" });
      } else {
        await create(payload).unwrap();
        notify("success", { message: "Canned response added" });
      }
      setModalOpen(false);
      setEditing(null);
      form.resetFields();
    } catch (err) {
      notify("error", { message: Helpers.errorHandler(err) });
    }
  };

  return (
    <Card
      style={{ borderRadius: 12 }}
      title="Reply templates"
      extra={
        canManage ? (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreate}
            style={{ background: BRAND, borderColor: BRAND }}
          >
            Add snippet
          </Button>
        ) : null
      }
    >
      <Table
        rowKey="id"
        loading={isLoading}
        dataSource={Array.isArray(data) ? data : []}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        columns={[
          { title: "Title", dataIndex: "title", width: 200 },
          { title: "Message", dataIndex: "body", ellipsis: true },
          ...(canManage
            ? [
                {
                  title: "",
                  width: 160,
                  render: (_, row) => (
                    <Space>
                      <Button size="small" onClick={() => openEdit(row)}>
                        Edit
                      </Button>
                      <Popconfirm
                        title="Delete this snippet?"
                        onConfirm={async () => {
                          try {
                            await remove(row.id).unwrap();
                            notify("success", { message: "Snippet deleted" });
                          } catch (err) {
                            notify("error", {
                              message: Helpers.errorHandler(err),
                            });
                          }
                        }}
                      >
                        <Button size="small" danger>
                          Delete
                        </Button>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      <Modal
        title={editing ? "Edit canned response" : "New canned response"}
        open={modalOpen}
        onCancel={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        okText="Save"
        onOk={() => form.submit()}
        confirmLoading={creating || updating}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={onSubmit}>
          <Form.Item
            name="title"
            label="Title"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input maxLength={120} placeholder="e.g. Acknowledge receipt" />
          </Form.Item>
          <Form.Item
            name="body"
            label="Message"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.TextArea
              rows={5}
              maxLength={5000}
              showCount
              placeholder="Reply text inserted into comments…"
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
