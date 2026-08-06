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
  Spin,
  Flex,
  DatePicker,
  Select,
} from "antd";
import { SaveOutlined } from "@ant-design/icons";
import { useParams, useNavigate } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import {
  useGetAgentQuery,
  useUpdateAgentMutation,
} from "@redux/api/agentApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import Services from "@services";
import BranchAccessFields from "@components/BranchAccessFields";
import { toBranchOptions, formatBranchLabel } from "@helpers/branches";
import dayjs from "dayjs";

const { Title } = Typography;

export default function EditUser() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();
  const PRIMARY_COLOR = "#701a40";

  const { data: user, isFetching } = useGetAgentQuery(id);
  const [updateAgent, { isLoading: isUpdating }] =
    useUpdateAgentMutation();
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

  useEffect(() => {
    if (user) {
      form.setFieldsValue({
        fullName: user.fullName,
        city: user.city,
        phone: user.phone,
        email: user.email,
        panNumber: user.panNumber,
        address: user.address,
        orgRoleId: user.orgRoleId ?? user.orgRole?.id,
        departmentId: user.departmentId ?? user.department?.id,
        branchIds:
          user.branchIds ??
          user.branches?.map((b) => b.id) ??
          (user.branchId || user.branch?.id
            ? [user.branchId ?? user.branch.id]
            : []),
        primaryBranchId:
          user.primaryBranchId ?? user.branchId ?? user.branch?.id,
        joinDate: user.joinDate ? dayjs(user.joinDate) : undefined,
        dob: user.dob ? dayjs(user.dob) : undefined,
      });

      // Keep currently assigned (possibly inactive) branches visible in the picker
      if (user.branches?.length) {
        setBranchOptions((prev) => {
          const byId = new Map(prev.map((o) => [o.value, o]));
          for (const b of user.branches) {
            if (!byId.has(b.id)) {
              byId.set(b.id, {
                value: b.id,
                label: `${formatBranchLabel(b)}${b.isActive === false ? " — inactive" : ""}`,
                disabled: b.isActive === false,
              });
            }
          }
          return Array.from(byId.values());
        });
      }
    }
  }, [user, form]);

  const onFinish = async (values) => {
    try {
      // Data transformation to align with updateAgentDto
      const payload = {
        fullName: values.fullName?.trim(),
        city: values.city?.trim(),
        phone: values.phone?.trim(),
        email: values.email?.trim().toLowerCase(),
        // panNumber & address use the 'optionalString' logic (empty -> undefined)
        panNumber: values.panNumber?.trim().toUpperCase() || undefined,
        address: values.address?.trim() || undefined,
        // Only send password if it has a value
        password: values.password?.trim() || undefined,
        // Only send orgRoleId if it changed from the current value
        orgRoleId:
          values.orgRoleId &&
          values.orgRoleId !== (user?.orgRoleId ?? user?.orgRole?.id)
            ? values.orgRoleId
            : undefined,
        departmentId: values.departmentId || null,
        branchIds: values.branchIds ?? [],
        primaryBranchId: values.primaryBranchId || null,
        // Coerce date for backend
        joinDate: values.joinDate ? dayjs(values.joinDate) : undefined,
        dob: values.dob ? dayjs(values.dob) : undefined,
      };

      // Remove undefined keys so we don't send empty fields to the partial update DTO
      Object.keys(payload).forEach(
        (key) => payload[key] === undefined && delete payload[key],
      );

      await updateAgent({ id, ...payload }).unwrap();
      notify("success", { message: "User Updated Successfully" });
      navigate("/super-admin/agents");
    } catch (err) {
      notify("error", {
        message: "Update Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  if (isFetching)
    return (
      <AppLayout>
        <Flex align="center" justify="center" style={{ minHeight: "60vh" }}>
          <Spin size="large" tip="Loading user profile..." />
        </Flex>
      </AppLayout>
    );

  return (
    <AppLayout>
      <PageShell
        title="Edit user"
        subtitle="Update profile details and portal access"
        backPath="/super-admin/agents"
      >
        <Card>
          <Form
            form={form}
            layout="vertical"
            onFinish={onFinish}
            size="large"
            requiredMark={false}
          >
            <Title level={5}>Personal Profile</Title>
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="fullName"
                  label="Full Name"
                  rules={[
                    { min: 2, message: "Minimum 2 characters" },
                    { max: 100, message: "Maximum 100 characters" },
                  ]}
                >
                  <Input placeholder="John Doe" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="city" label="City">
                  <Input placeholder="Pune" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="phone"
                  label="Phone"
                  rules={[
                    {
                      pattern: /^[6-9]\d{9}$/,
                      message: "Invalid Indian number",
                    },
                  ]}
                >
                  <Input addonBefore="+91" maxLength={10} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="email"
                  label="Email Address"
                  rules={[{ type: "email", message: "Invalid email format" }]}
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
            <Title level={5}>Access & Security</Title>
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
                      message: "Invalid PAN format",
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
                    label="Reset Password"
                    rules={[
                      { min: 8, message: "Minimum 8 characters" },
                      { max: 72, message: "Maximum 72 characters" },
                    ]}
                    extra="Shown because this role allows portal login"
                  >
                    <Input.Password placeholder="Leave blank to keep current" />
                  </Form.Item>
                </Col>
              ) : null}
              <Col span={24}>
                <Form.Item name="address" label="Full Address">
                  <Input.TextArea
                    rows={2}
                    placeholder="Building, Street, Area..."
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
                marginTop: 20,
              }}
            >
              <Button onClick={() => navigate("/super-admin/agents")}>
                Cancel
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={isUpdating}
                icon={<SaveOutlined />}
                style={{ background: PRIMARY_COLOR, border: "none" }}
              >
                Update User
              </Button>
            </Space>
          </Form>
        </Card>
      </PageShell>
    </AppLayout>
  );
}
