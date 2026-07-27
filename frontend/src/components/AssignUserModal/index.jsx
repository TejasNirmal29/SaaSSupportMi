// Modal for assigning multiple users (assignees) to a ticket
import { useMemo, useState } from "react";
import {
  Avatar,
  Button,
  Divider,
  Empty,
  Flex,
  Form,
  Modal,
  Select,
  Table,
  Typography,
} from "antd";
import { UserAddOutlined, DeleteOutlined } from "@ant-design/icons";
import {
  useAssignUserMutation,
  useRemoveUserMutation,
} from "@redux/api/ticketApi";
import { useGetAgentOptionsQuery } from "@redux/api/agentApi";
import { useNotifier } from "@components/NotificationProvider";

const { Text } = Typography;
const BRAND = "#701a40";

function employeeCode(user) {
  return user?.employeeId ?? user?.techId;
}

export default function AssignUserModal({ ticket, onClose }) {
  const notify = useNotifier();
  const [form] = Form.useForm();
  const [selectedUserIds, setSelectedUserIds] = useState([]);

  const { data: usersRes } = useGetAgentOptionsQuery();
  const users = Array.isArray(usersRes)
    ? usersRes
    : Array.isArray(usersRes?.data)
      ? usersRes.data
      : Array.isArray(usersRes?.data?.data)
        ? usersRes.data.data
        : [];
  const currentAssignments = ticket.ticketAssignments ?? [];

  const availableUsers = useMemo(() => {
    const assignedIds = new Set(currentAssignments.map((a) => a.technicianId));
    return users.filter((user) => !assignedIds.has(user.id));
  }, [users, currentAssignments]);

  const [assignUser, { isLoading }] = useAssignUserMutation();
  const [removeUser, { isLoading: isRemoving }] = useRemoveUserMutation();

  const columns = [
    {
      title: "Assignee",
      dataIndex: ["technician", "fullName"],
      key: "fullName",
      render: (_, record) => (
        <Flex align="center" gap={8}>
          <Avatar
            size={28}
            style={{ background: BRAND, fontSize: 12, fontWeight: 700 }}
          >
            {record.technician?.fullName?.[0]?.toUpperCase()}
          </Avatar>
          <div>
            <Text strong style={{ display: "block" }}>
              {record.technician?.fullName}
            </Text>
            <Text
              type="secondary"
              style={{ fontSize: 11, fontFamily: "monospace" }}
            >
              #{employeeCode(record.technician)}
            </Text>
          </div>
        </Flex>
      ),
    },
    {
      title: "Email",
      dataIndex: ["technician", "email"],
      key: "email",
      render: (email) => <Text style={{ fontSize: 12 }}>{email}</Text>,
    },
    {
      title: "Assigned Date",
      dataIndex: "assignedAt",
      key: "assignedAt",
      render: (date) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {new Date(date).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </Text>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 60,
      align: "center",
      render: (_, record) => (
        <Button
          type="text"
          danger
          icon={<DeleteOutlined />}
          size="small"
          onClick={() => handleRemoveUser(record.id)}
          loading={isRemoving}
        />
      ),
    },
  ];

  const handleRemoveUser = async (assignmentId) => {
    const userToRemove = currentAssignments.find((a) => a.id === assignmentId);
    if (!userToRemove) return;

    try {
      await removeUser({
        id: ticket.id,
        technicianId: userToRemove.technicianId,
      }).unwrap();

      notify("success", { message: "Assignee removed successfully" });
      onClose();
    } catch (err) {
      notify("error", {
        message: "Failed to remove assignee",
        description: err?.data?.message || err?.message,
      });
    }
  };

  const handleAddUser = async () => {
    if (selectedUserIds.length === 0) {
      notify("warning", { message: "Please select at least one user" });
      return;
    }

    try {
      await assignUser({
        id: ticket.id,
        technicianIds: selectedUserIds,
      }).unwrap();

      notify("success", { message: "Users assigned successfully" });
      onClose();
    } catch (err) {
      notify("error", {
        message: "Failed to assign user(s)",
        description: err?.data?.message || err?.message,
      });
    }
  };

  return (
    <Modal
      title={
        <Flex align="center" gap={8}>
          <UserAddOutlined style={{ fontSize: 18, color: BRAND }} />
          <span>Assign User</span>
        </Flex>
      }
      open={true}
      onCancel={onClose}
      footer={null}
      width={700}
    >
      <div style={{ paddingTop: 12 }}>
        <div style={{ marginBottom: 24 }}>
          <Form form={form} layout="vertical">
            <Form.Item label="Add user">
              <Select
                size="large"
                allowClear
                mode="multiple"
                placeholder="Select one or more users"
                value={selectedUserIds}
                onChange={setSelectedUserIds}
                options={availableUsers.map((user) => ({
                  value: user.id,
                  label: (
                    <Flex align="center" gap={8}>
                      <Avatar
                        size={20}
                        style={{
                          background: BRAND,
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {user.fullName?.[0]?.toUpperCase()}
                      </Avatar>
                      <span>{user.fullName}</span>
                      <Text
                        type="secondary"
                        style={{ fontSize: 11, fontFamily: "monospace" }}
                      >
                        #{employeeCode(user)}
                      </Text>
                    </Flex>
                  ),
                }))}
              />
            </Form.Item>
            <Button
              type="primary"
              icon={<UserAddOutlined />}
              onClick={handleAddUser}
              loading={isLoading}
              block
              style={{ borderRadius: 6 }}
            >
              Assign
            </Button>
          </Form>
        </div>

        <Divider style={{ margin: "16px 0" }} />

        <div>
          <Text
            strong
            style={{ display: "block", marginBottom: 12, fontSize: 12 }}
          >
            Currently Assigned ({currentAssignments.length})
          </Text>
          {currentAssignments.length === 0 ? (
            <Empty
              description="No users assigned"
              style={{ paddingBlock: 20 }}
            />
          ) : (
            <Table
              columns={columns}
              dataSource={currentAssignments.map((assignment, index) => ({
                ...assignment,
                key: assignment.id || index,
              }))}
              pagination={false}
              size="small"
              style={{ fontSize: 12 }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
