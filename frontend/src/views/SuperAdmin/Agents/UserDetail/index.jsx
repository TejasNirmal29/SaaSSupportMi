import {
  Card,
  Col,
  Typography,
  Tag,
  Button,
  Descriptions,
  Badge,
  Spin,
  Avatar,
  Divider,
  Flex,
  Space,
} from "antd";
import {
  EditOutlined,
  PhoneOutlined,
  MailOutlined,
  HomeOutlined,
} from "@ant-design/icons";
import { useParams, useNavigate } from "react-router-dom";
import { toDatePickerValue } from "@helpers/dateOnly";

import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useGetAgentQuery } from "@redux/api/agentApi";

const { Title, Text } = Typography;

const THEME = {
  primary: "#701a40",
  borderRadius: 16,
};

export default function UserDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Destructure data correctly - backend returns { success, message, data: { ... } }
  const { data: response, isFetching } = useGetAgentQuery(id);
  const user = response;
  const employeeId = user?.employeeId ?? user?.techId;

  if (isFetching) {
    return (
      <AppLayout>
        <Flex align="center" justify="center" style={{ minHeight: "60vh" }}>
          <Spin size="large" tip="Fetching user profile..." />
        </Flex>
      </AppLayout>
    );
  }

  const items = [
    {
      key: "1",
      label: "Full Name",
      children: <Text strong>{user?.fullName}</Text>,
    },
    {
      key: "2",
      label: "Employee ID",
      children: (
        <Tag color="default" style={{ fontWeight: "bold" }}>
          {employeeId}
        </Tag>
      ),
    },
    {
      key: "3",
      label: "Status",
      children: (
        <Badge
          status={user?.isActive ? "success" : "error"}
          text={user?.isActive ? "Active Account" : "Inactive"}
        />
      ),
    },
    {
      key: "4",
      label: "Phone Number",
      children: (
        <Space>
          <PhoneOutlined style={{ color: "#8c8c8c" }} />
          <Text copyable>{user?.phone}</Text>
        </Space>
      ),
    },
    {
      key: "5",
      label: "Email Address",
      children: (
        <Space>
          <MailOutlined style={{ color: "#8c8c8c" }} />
          <Text copyable>{user?.email}</Text>
        </Space>
      ),
    },
    {
      key: "6",
      label: "PAN Number",
      children: (
        <Tag color="blue" style={{ textTransform: "uppercase" }}>
          <Text copyable textTransform>
            {user?.panNumber || "Not Provided"}
          </Text>
        </Tag>
      ),
    },
    {
      key: "7",
      label: "City / Region",
      children: user?.city,
    },
    {
      key: "8",
      label: "Joined Date",
      children: user?.joinDate
        ? toDatePickerValue(user.joinDate)?.format("DD MMMM YYYY")
        : "—",
    },
    {
      key: "9",
      label: "Date of Birth",
      children: user?.dob ? toDatePickerValue(user.dob)?.format("DD MMMM YYYY") : "—",
    },
    {
      key: "10",
      label: "Current Address",
      children: (
        <Flex gap={8}>
          <HomeOutlined style={{ color: "#8c8c8c", marginTop: 4 }} />
          <Text>{user?.address || "No address on file"}</Text>
        </Flex>
      ),
      span: 3,
    },
    {
      key: "11",
      label: "Role",
      children: user?.orgRole?.name || "—",
    },
    {
      key: "12",
      label: "Ticket visibility",
      children: user?.orgRole?.ticketVisibility || "—",
    },
    {
      key: "13",
      label: "Department",
      children: user?.department?.name || "—",
    },
    {
      key: "14",
      label: "Primary branch",
      children: (() => {
        const primary =
          user?.branches?.find((b) => b.isPrimary) ||
          user?.branch ||
          null;
        if (!primary?.name) return "—";
        return (
          <Tag color="blue">
            {primary.code
              ? `${primary.name} (${primary.code})`
              : primary.name}
          </Tag>
        );
      })(),
    },
    {
      key: "15",
      label: "Assigned branches",
      children: user?.branches?.length ? (
        <Space size={[4, 4]} wrap>
          {user.branches.map((b) => (
            <Tag key={b.id} color={b.isPrimary ? "blue" : "default"}>
              {b.code ? `${b.name} (${b.code})` : b.name}
              {b.isPrimary ? " · primary" : ""}
            </Tag>
          ))}
        </Space>
      ) : (
        "—"
      ),
      span: 2,
    },
  ];

  return (
    <AppLayout>
      <PageShell
        title="User Profile"
        subtitle="Comprehensive view of user details"
        backPath="/super-admin/agents"
        extra={[
          <Button
            key="edit"
            type="primary"
            icon={<EditOutlined />}
            onClick={() => navigate(`/super-admin/agents/edit/${id}`)}
            style={{
              background: THEME.primary,
              borderRadius: 8,
              border: "none",
            }}
          >
            Edit Profile
          </Button>,
        ]}
      >
        <Col span={24}>
          <Card
            bordered={false}
            style={{
              borderRadius: THEME.borderRadius,
              boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
            }}
          >
            <Flex align="center" gap={20} style={{ marginBottom: 24 }}>
              <Avatar
                style={{
                  backgroundColor: user?.isActive ? THEME.primary : "#f5f5f5",
                  color: user?.isActive ? "#fff" : "#bfbfbf",
                  fontSize: 24,
                  fontWeight: "bold",
                }}
                size={80}
              >
                {user?.fullName?.charAt(0).toUpperCase()}
              </Avatar>
              <div>
                <Title level={2} style={{ margin: 0 }}>
                  {user?.fullName}
                </Title>
                <Flex gap={8} align="center">
                  <Text type="secondary" style={{ fontSize: 16 }}>
                    {employeeId}
                  </Text>
                  <Divider type="vertical" />
                  <Tag color={user?.isActive ? "green" : "red"}>
                    {user?.isActive ? "Verified" : "Pending"}
                  </Tag>
                </Flex>
              </div>
            </Flex>

            <Divider />

            <Descriptions
              title={
                <Text strong style={{ fontSize: 18 }}>
                  System Information
                </Text>
              }
              bordered
              column={{ xxl: 3, xl: 3, lg: 2, md: 2, sm: 1, xs: 1 }}
              items={items}
            />
          </Card>
        </Col>
      </PageShell>
    </AppLayout>
  );
}
