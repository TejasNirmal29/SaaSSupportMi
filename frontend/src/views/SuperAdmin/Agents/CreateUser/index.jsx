import { useEffect, useState } from "react";
import {
  Form,
  Input,
  Button,
  Card,
  Row,
  Col,
  Typography,
  Divider,
  Space,
  DatePicker,
  Select,
} from "antd";
import { useNavigate } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useCreateAgentMutation } from "@redux/api/agentApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { toDateOnlyString } from "@helpers/dateOnly";
import Services from "@services";
import BranchAccessFields from "@components/BranchAccessFields";
import { toBranchOptions } from "@helpers/branches";
import dayjs from "dayjs";

const { Title } = Typography;

export default function CreateUser() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();
  const [createAgent, { isLoading }] = useCreateAgentMutation();
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [departmentOptions, setDepartmentOptions] = useState([]);
  const [branchOptions, setBranchOptions] = useState([]);
  const selectedRoleId = Form.useWatch("orgRoleId", form);
  const selectedRole = roles.find((r) => r.id === selectedRoleId);
  const portalLoginAllowed = selectedRole
    ? selectedRole.portalAccess !== false
    : true;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rolesRes, deptRes, branchRes] = await Promise.all([
          Services.listOrgRoles(),
          Services.listDepartments({ page: 1, limit: 100 }),
          Services.listBranches({ page: 1, limit: 100, activeOnly: true }),
        ]);
        const memberRoles = (rolesRes?.data ?? []).filter(
          (r) =>
            (r.baseRole === "EMPLOYEE" || r.baseRole === "ORG_ADMIN") &&
            r.slug !== "org-owner",
        );
        if (mounted) {
          setRoles(memberRoles);
          setDepartmentOptions(
            (deptRes?.data?.data ?? []).map((d) => ({
              value: d.id,
              label: d.name,
            })),
          );
          setBranchOptions(toBranchOptions(branchRes?.data?.data ?? []));
        }
      } catch (err) {
        notify("error", {
          message: "Failed to load form options",
          description: Helpers.errorHandler(err),
        });
      } finally {
        if (mounted) setRolesLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify]);

  const onFinish = async (values) => {
    try {
      const role = roles.find((r) => r.id === values.orgRoleId);
      const needsPassword = role ? role.portalAccess !== false : true;
      const payload = {
        ...values,
        fullName: values.fullName?.trim(),
        city: values.city?.trim(),
        phone: values.phone?.trim(),
        email: values.email?.trim().toLowerCase(),
        orgRoleId: values.orgRoleId,
        departmentId: values.departmentId || null,
        branchIds: values.branchIds ?? [],
        primaryBranchId: values.primaryBranchId || null,
        panNumber: values.panNumber?.trim().toUpperCase() || undefined,
        address: values.address?.trim() || undefined,
        joinDate: toDateOnlyString(values.joinDate),
        dob: toDateOnlyString(values.dob),
        ...(needsPassword
          ? { password: values.password }
          : values.password
            ? { password: values.password }
            : { password: undefined }),
      };
      if (!needsPassword) {
        delete payload.password;
      }

      await createAgent(payload).unwrap();

      notify("success", { message: "User Created Successfully" });
      navigate("/super-admin/agents");
    } catch (err) {
      notify("error", {
        message: "Creation Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <AppLayout>
      <PageShell
        title="Add user"
        subtitle="Register a new user and assign a role for portal access"
        backPath="/super-admin/agents"
      >
        <Card>
          <Form
            form={form}
            layout="vertical"
            onFinish={onFinish}
            size="large"
            initialValues={{
              joinDate: dayjs(),
            }}
          >
            <Title level={5}>Personal Profile</Title>
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="fullName"
                  label="Full Name"
                  rules={[
                    { required: true, message: "Please enter full name" },
                    { min: 2, message: "Name must be at least 2 characters" },
                  ]}
                >
                  <Input placeholder="John Doe" />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item
                  name="city"
                  label="City"
                  rules={[{ required: true, message: "City is required" }]}
                >
                  <Input placeholder="Pune" />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item
                  name="phone"
                  label="Phone Number"
                  rules={[
                    { required: true, message: "Mobile number is required" },
                    {
                      pattern: /^[6-9]\d{9}$/,
                      message: "Invalid Indian mobile number",
                    },
                  ]}
                >
                  <Input
                    addonBefore="+91"
                    maxLength={10}
                    placeholder="9876543210"
                  />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item
                  name="email"
                  label="Email Address"
                  rules={[
                    { required: true, message: "Email is required" },
                    { type: "email", message: "Invalid email format" },
                  ]}
                >
                  <Input placeholder="john@example.com" />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item name="joinDate" label="Joining Date">
                  <DatePicker style={{ width: "100%" }} format="DD-MM-YYYY" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="dob" label="Date of Birth">
                  <DatePicker style={{ width: "100%" }} format="DD-MM-YYYY" />
                </Form.Item>
              </Col>
            </Row>

            <Divider />

            <Title level={5}>Professional & Security</Title>
            <Row gutter={16}>
              <Col span={24}>
                <Form.Item
                  name="orgRoleId"
                  label="Role & permissions"
                  rules={[
                    { required: true, message: "Please select a role" },
                  ]}
                  extra="Portal access and capabilities come from this role"
                >
                  <Select
                    placeholder="Select a role"
                    loading={rolesLoading}
                    onChange={() => form.setFieldsValue({ password: undefined })}
                    options={roles.map((r) => ({
                      value: r.id,
                      label: `${r.name} — ${
                        r.baseRole === "ORG_ADMIN"
                          ? "Org Admin portal"
                          : r.portalAccess === false
                            ? "no portal login"
                            : "Employee portal"
                      }`,
                    }))}
                  />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item
                  name="departmentId"
                  label="Department"
                  extra="Used for department ticket visibility"
                >
                  <Select
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select department"
                    options={departmentOptions}
                  />
                </Form.Item>
              </Col>

              <Col span={12}>
                <Form.Item
                  name="panNumber"
                  label="PAN Number"
                  rules={[
                    {
                      pattern: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i,
                      message: "Invalid PAN format (e.g. ABCDE1234F)",
                    },
                  ]}
                >
                  <Input
                    placeholder="ABCDE1234F"
                    style={{ textTransform: "uppercase" }}
                    maxLength={10}
                  />
                </Form.Item>
              </Col>

              {selectedRoleId && portalLoginAllowed ? (
                <Col span={12}>
                  <Form.Item
                    name="password"
                    label="Portal Password"
                    rules={[
                      {
                        required: true,
                        message:
                          "Required — this role can sign into the portal",
                      },
                      {
                        min: 8,
                        message: "Password must be at least 8 characters",
                      },
                      { max: 72, message: "Password too long" },
                    ]}
                    extra="Shown because this role allows portal login"
                  >
                    <Input.Password placeholder="Min 8 characters" />
                  </Form.Item>
                </Col>
              ) : null}

              <Col span={24}>
                <Form.Item name="address" label="Full Address">
                  <Input.TextArea
                    rows={3}
                    placeholder="Full residential address..."
                  />
                </Form.Item>
              </Col>
            </Row>

            <Divider />
            <BranchAccessFields form={form} options={branchOptions} />

            <Space
              style={{
                width: "100%",
                justifyContent: "flex-end",
                marginTop: 24,
              }}
            >
              <Button onClick={() => navigate("/super-admin/agents")}>
                Cancel
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={isLoading}
                style={{ background: "#701a40", border: "none", minWidth: 120 }}
              >
                Save User
              </Button>
            </Space>
          </Form>
        </Card>
      </PageShell>
    </AppLayout>
  );
}
