import {
  Form,
  Input,
  Button,
  Card,
  Row,
  Col,
  Divider,
  Space,
  Flex,
} from "antd";
import {
  PlusOutlined,
  InfoCircleOutlined,
  UserOutlined,
  EnvironmentOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useCreateCustomerMutation } from "@redux/api/customerApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { isGoogleMapsUrl, normalizeCustomerIndianMobile } from "@helpers/customerValidation";

const PRIMARY_COLOR = "#701a40";

export default function CreateCustomer() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();

  const [createCustomer, { isLoading: isCreating }] =
    useCreateCustomerMutation();

  // ─── Submit ───────────────────────────────────────────────────────────────
  const onFinish = async (values) => {
    const payload = {
      companyName: values.companyName.trim(),
      pocName: values.pocName.trim(),
      pocPhone: values.pocPhone.trim(),
      pocEmail: values.pocEmail.toLowerCase().trim(),
      city: values.city.trim(),
      ...(values.address?.trim() && { address: values.address.trim() }),
      ...(values.gmapLink?.trim() && { gmapLink: values.gmapLink.trim() }),
    };

    try {
      await createCustomer(payload).unwrap();
      notify("success", {
        message: "Onboarding Successful",
        description: `${values.companyName} has been added to the system.`,
      });
      navigate("/super-admin/customers");
    } catch (err) {
      notify("error", {
        message: "Onboarding Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <AppLayout>
      <PageShell
        title="Onboard Customer"
        subtitle="Register a company and primary contact person"
        backPath="/super-admin/customers"
      >
        <Form form={form} layout="vertical" onFinish={onFinish} size="large">
          <Row gutter={[24, 24]}>
            {/* ── Left: Main Content ──────────────────────────────────── */}
            <Col xs={24} lg={16}>
              <Flex vertical gap={24}>
                {/* Organization Details */}
                <Card
                  title={
                    <Space>
                      <InfoCircleOutlined /> Organization Details
                    </Space>
                  }
                  bordered={false}
                  style={{ borderRadius: 12 }}
                >
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="companyName"
                        label="Company Name"
                        rules={[{ required: true, whitespace: true, min: 2, max: 100, message: "Enter a company name between 2 and 100 characters" }]}
                      >
                        <Input maxLength={100} placeholder="e.g. Acme Corp" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="city"
                        label="City"
                        rules={[{ required: true, whitespace: true, min: 2, max: 100, message: "Enter a city between 2 and 100 characters" }]}
                      >
                        <Input maxLength={100} placeholder="e.g. Pune" />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="address" label="Office Address" rules={[{ validator: (_, value) => !value?.trim() || (value.trim().length >= 2 && value.length <= 300) ? Promise.resolve() : Promise.reject(new Error(value.trim().length < 2 ? "Address must be at least 2 characters" : "Address must be 300 characters or fewer")) }]}>
                        <Input.TextArea
                          placeholder="Full physical address"
                          rows={2}
                          maxLength={300}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="gmapLink"
                        label="Google Maps Link"
                        rules={[{ validator: (_, value) => !value || isGoogleMapsUrl(value) ? Promise.resolve() : Promise.reject(new Error("Use a secure Google Maps link")) }]}
                      >
                        <Input
                          prefix={<EnvironmentOutlined />}
                          maxLength={2048}
                          placeholder="https://maps.app.goo.gl/..."
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Card>

                {/* Point of Contact */}
                <Card
                  title={
                    <Space>
                      <UserOutlined /> Primary Point of Contact
                    </Space>
                  }
                  bordered={false}
                  style={{ borderRadius: 12 }}
                >
                  <Row gutter={16}>
                    <Col span={24}>
                      <Form.Item
                        name="pocName"
                        label="Contact Person Name"
                        rules={[{ required: true, whitespace: true, min: 2, max: 100, message: "Enter a contact name between 2 and 100 characters" }]}
                      >
                        <Input maxLength={100} placeholder="e.g. John Doe" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="pocPhone"
                        label="Mobile Number"
                        rules={[
                          { required: true, message: "Required" },
                          { validator: (_, value) => !value || normalizeCustomerIndianMobile(value) ? Promise.resolve() : Promise.reject(new Error("Enter a valid Indian mobile number")) },
                        ]}
                      >
                        <Input maxLength={18} placeholder="+91 98765 43210" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="pocEmail"
                        label="Email Address"
                        rules={[
                          { required: true, message: "Required" },
                          { type: "email", message: "Invalid email" },
                          { max: 254, message: "Email address must be 254 characters or fewer" },
                        ]}
                      >
                        <Input maxLength={254} placeholder="poc@company.com" />
                      </Form.Item>
                    </Col>
                  </Row>
                </Card>

              </Flex>
            </Col>
          </Row>

          <Divider />

          <Flex justify="flex-end" gap="middle">
            <Button
              size="large"
              onClick={() => navigate("/super-admin/customers")}
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              loading={isCreating}
              icon={<PlusOutlined />}
              style={{
                backgroundColor: PRIMARY_COLOR,
                borderColor: PRIMARY_COLOR,
              }}
            >
              Confirm & Create
            </Button>
          </Flex>
        </Form>
      </PageShell>
    </AppLayout>
  );
}
