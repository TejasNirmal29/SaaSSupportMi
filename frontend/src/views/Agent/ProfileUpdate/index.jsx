import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Card,
  Form,
  Input,
  Button,
  DatePicker,
  Divider,
  Space,
  Descriptions,
  Tag,
  Typography,
} from "antd";
import {
  UserOutlined,
  PhoneOutlined,
  MailOutlined,
  EnvironmentOutlined,
  SaveOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { useSelector } from "react-redux";
import {
  useUpdateAgentProfileMutation,
  useGetAgentProfileQuery,
} from "@redux/api/agentApi";
import { useNotifier } from "@components/NotificationProvider";
import AppLayout from "@layouts/index";
import dayjs from "dayjs";
import PageShell from "@layouts/PageShell";
import { homePathForRole } from "@helpers/permissions";

const BRAND = "#701a40";
const { Text } = Typography;

const TICKET_VISIBILITY_LABELS = {
  OWN: "Only my tickets",
  ASSIGNED: "Assigned to me",
  DEPARTMENT: "My department tickets",
  BRANCH: "My branch tickets",
  ORGANIZATION: "All organization tickets",
};

// Helper to safely convert date values to dayjs
const toDateObject = (value) => {
  if (!value) return null;
  if (dayjs.isDayjs(value)) return value;

  // Handle ISO strings and various date formats
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed : null;
};

// Helper to convert dayjs to ISO string for API submission (preserve date, avoid timezone shift)
const toISOString = (dayjsValue) => {
  if (!dayjsValue) return undefined;
  if (dayjs.isDayjs(dayjsValue)) {
    // Format as YYYY-MM-DD then append UTC time to avoid timezone shifts
    const dateStr = dayjsValue.format("YYYY-MM-DD");
    return `${dateStr}T00:00:00.000Z`;
  }
  return dayjsValue;
};

export default function EmployeeProfileUpdate() {
  const notify = useNotifier();
  const [form] = Form.useForm();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const { data: profileData } = useGetAgentProfileQuery();
  const [updateProfile, { isLoading }] = useUpdateAgentProfileMutation();
  const [updatedDetails, setUpdatedDetails] = useState(null);

  React.useEffect(() => {
    const data = profileData || user;

    if (data) {
      form.setFieldsValue({
        fullName: data.fullName || "",
        email: data.email || "",
        phone: data.phone || "",
        city: data.city || "",
        address: data.address || "",
        panNumber: data.panNumber || "",
        dob: toDateObject(data.dob),
        joinDate: toDateObject(data.joinDate),
      });

      setUpdatedDetails(data);
    }
  }, [profileData, user, form]);

  const handleSubmit = async (values) => {
    try {
      // Filter out empty fields
      const payload = {};
      if (values.fullName && values.fullName !== user?.fullName)
        payload.fullName = values.fullName;
      if (values.email && values.email !== user?.email)
        payload.email = values.email;
      if (values.phone && values.phone !== user?.phone)
        payload.phone = values.phone;
      if (values.city && values.city !== user?.city) payload.city = values.city;
      if (values.address && values.address !== user?.address)
        payload.address = values.address;
      if (values.panNumber && values.panNumber !== user?.panNumber)
        payload.panNumber = values.panNumber;

      // Properly convert dayjs dates to ISO strings
      if (values.dob) {
        const dobIso = toISOString(values.dob);
        if (dobIso && dobIso !== user?.dob) payload.dob = dobIso;
      }
      if (values.joinDate) {
        const joinDateIso = toISOString(values.joinDate);
        if (joinDateIso && joinDateIso !== user?.joinDate)
          payload.joinDate = joinDateIso;
      }
      // password updates are not allowed from this page

      // Check if any changes were made
      if (Object.keys(payload).length === 0) {
        notify("warning", { message: "No changes to update" });
        return;
      }

      await updateProfile(payload).unwrap();
      notify("success", {
        message: "Profile updated successfully",
        description: "Redirecting to home...",
      });

      // merge and show updated details locally
      const merged = { ...user, ...payload };

      setUpdatedDetails(merged);

      form.setFieldsValue({
        ...merged,
        dob: toDateObject(merged.dob),
        joinDate: toDateObject(merged.joinDate),
      });

      // navigate after success
      navigate(homePathForRole(user?.role) || "/agent/home");
    } catch (err) {
      notify("error", {
        message: "Failed to update profile",
        description: err?.data?.message || err?.message,
      });
    }
  };

  return (
    <AppLayout>
      <PageShell
        title="Update Profile"
        subtitle="Update your profile information"
        backPath={homePathForRole(user?.role) || "/"}
      >
        <Card
          title={
            <Space>
              <SafetyCertificateOutlined style={{ color: BRAND }} />
              Access & account
            </Space>
          }
          style={{ marginBottom: 24 }}
        >
          <Descriptions column={1} size="small">
            <Descriptions.Item label="Role">
              {user?.orgRoleName || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Portal">
              <Tag color={user?.role === "EMPLOYEE" ? "green" : "blue"}>
                {user?.role === "EMPLOYEE"
                  ? "Employee portal"
                  : "Admin portal"}
              </Tag>
            </Descriptions.Item>
            {user?.ticketVisibility && (
              <Descriptions.Item label="Ticket visibility">
                {TICKET_VISIBILITY_LABELS[user.ticketVisibility] ||
                  user.ticketVisibility}
              </Descriptions.Item>
            )}
            <Descriptions.Item label="Permissions">
              {user?.permissions?.length ? (
                <Space size={[4, 4]} wrap>
                  {user.permissions.slice(0, 8).map((perm) => (
                    <Tag key={perm}>{perm}</Tag>
                  ))}
                  {user.permissions.length > 8 && (
                    <Tag>+{user.permissions.length - 8} more</Tag>
                  )}
                </Space>
              ) : (
                <Text type="secondary">No permissions assigned</Text>
              )}
            </Descriptions.Item>
          </Descriptions>
        </Card>

        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Divider style={{ margin: "12px 0 16px 0" }} />

          <Form.Item
            name="fullName"
            label="Full Name"
            rules={[{ min: 2, message: "Name must be at least 2 characters" }]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="Enter full name"
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="email"
            label="Email"
            rules={[{ type: "email", message: "Invalid email format" }]}
          >
            <Input
              prefix={<MailOutlined />}
              placeholder="Enter email"
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="phone"
            label="Phone"
            rules={[
              {
                pattern: /^[6-9]\d{9}$/,
                message:
                  "Phone must be valid Indian number (10 digits starting with 6-9)",
              },
            ]}
          >
            <Input
              prefix={<PhoneOutlined />}
              placeholder="Enter phone number"
              size="large"
            />
          </Form.Item>

          <Form.Item name="city" label="City">
            <Input
              prefix={<EnvironmentOutlined />}
              placeholder="Enter city"
              size="large"
            />
          </Form.Item>

          <Form.Item name="address" label="Address">
            <Input.TextArea placeholder="Enter address" rows={3} />
          </Form.Item>

          <Form.Item
            name="panNumber"
            label="PAN Number"
            rules={[
              {
                pattern: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
                message: "Invalid PAN number format",
              },
            ]}
          >
            <Input
              placeholder="Enter PAN number (e.g., ABCDE1234F)"
              size="large"
              style={{ textTransform: "uppercase" }}
            />
          </Form.Item>

          <Form.Item name="joinDate" label="Join Date">
            <DatePicker
              style={{ width: "100%" }}
              placeholder="Select join date"
              format="DD/MM/YYYY"
              size="large"
            />
          </Form.Item>

          <Form.Item name="dob" label="Date of Birth">
            <DatePicker
              style={{ width: "100%" }}
              placeholder="Select date of birth"
              format="DD/MM/YYYY"
              size="large"
            />
          </Form.Item>

          <Divider style={{ margin: "16px 0" }} />

          <Space style={{ width: "100%" }} size="middle">
            <Button
              type="primary"
              htmlType="submit"
              icon={<SaveOutlined />}
              size="large"
              loading={isLoading}
              style={{
                background: BRAND,
                borderColor: BRAND,
                minWidth: 120,
              }}
            >
              Save Changes
            </Button>
            <Button
              size="large"
              onClick={() => {
                const data = profileData || user;

                form.setFieldsValue({
                  fullName: data.fullName || "",
                  email: data.email || "",
                  phone: data.phone || "",
                  city: data.city || "",
                  address: data.address || "",
                  panNumber: data.panNumber || "",
                  dob: toDateObject(data.dob),
                  joinDate: toDateObject(data.joinDate),
                });
              }}
              disabled={isLoading}
            >
              Reset
            </Button>
          </Space>
        </Form>
        {updatedDetails && (
          <div style={{ marginTop: 24 }}>
            <Card title="Updated Details">
              <p>
                <strong>Full Name:</strong> {updatedDetails.fullName}
              </p>
              <p>
                <strong>Email:</strong> {updatedDetails.email}
              </p>
              <p>
                <strong>Phone:</strong> {updatedDetails.phone}
              </p>
              <p>
                <strong>City:</strong> {updatedDetails.city}
              </p>
              <p>
                <strong>Address:</strong> {updatedDetails.address}
              </p>
              <p>
                <strong>PAN Number:</strong> {updatedDetails.panNumber || "N/A"}
              </p>
              <p>
                <strong>Join Date:</strong>{" "}
                {toDateObject(updatedDetails.joinDate)?.format("DD MMM YYYY") ||
                  "N/A"}
              </p>
              <p>
                <strong>Date of Birth:</strong>{" "}
                {toDateObject(updatedDetails.dob)?.format("DD MMM YYYY") ||
                  "N/A"}
              </p>
            </Card>
          </div>
        )}
      </PageShell>
    </AppLayout>
  );
}
