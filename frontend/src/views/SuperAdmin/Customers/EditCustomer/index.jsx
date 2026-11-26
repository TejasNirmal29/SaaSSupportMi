import { useEffect } from "react";
import {
  Form,
  Input,
  Button,
  Card,
  Row,
  Col,
  Switch,
  Divider,
  Space,
  Spin,
  Flex,
} from "antd";
import {
  SaveOutlined,
  InfoCircleOutlined,
  UserOutlined,
  SettingOutlined,
  GlobalOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import {
  useGetCustomerQuery,
  useUpdateCustomerMutation,
} from "@redux/api/customerApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { isGoogleMapsUrl, normalizeCustomerIndianMobile } from "@helpers/customerValidation";

const PRIMARY_COLOR = "#701a40";

export default function EditCustomer() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();

  // ─── API hooks ─────────────────────────────────────────────────────────────
  const { data: customerRes, isLoading: isFetching } = useGetCustomerQuery(id);
  const [updateCustomer, { isLoading: isUpdating }] =
    useUpdateCustomerMutation();

  const customerData = customerRes?.data;

  // ─── Seed form when data arrives ──────────────────────────────────────────
  useEffect(() => {
    if (!customerData) return;

    form.setFieldsValue({
      companyName: customerData.companyName,
      pocName: customerData.pocName,
      pocPhone: customerData.pocPhone,
      pocEmail: customerData.pocEmail,
      city: customerData.city,
      address: customerData.address,
      gmapLink: customerData.gmapLink,
      isActive: !!customerData.isActive,
    });
  }, [customerData, form]);

  // ─── Submit ───────────────────────────────────────────────────────────────
  const onFinish = async (values) => {
    const payload = {
      companyName: values.companyName,
      pocName: values.pocName,
      pocPhone: values.pocPhone,
      pocEmail: values.pocEmail.toLowerCase().trim(),
      city: values.city,
      address: values.address?.trim() || null,
      gmapLink: values.gmapLink?.trim() || null,
      isActive: !!values.isActive,
    };

    try {
      await updateCustomer({ id, ...payload }).unwrap();
      notify("success", {
        message: "Success",
        description: "Customer updated successfully",
      });
      navigate("/super-admin/customers");
    } catch (err) {
      notify("error", {
        message: "Update Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  if (isFetching) {
    return (
      <AppLayout>
        <Flex align="center" justify="center" style={{ minHeight: "60vh" }}>
          <Spin size="large" />
        </Flex>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageShell
        title="Edit Customer"
        subtitle={`Updating: ${customerData?.companyName || "…"}`}
        backPath="/super-admin/customers"
      >
        <Form form={form} layout="vertical" onFinish={onFinish} size="large">
          <Row gutter={[24, 24]}>
            {/* ── Left: Core Info ─────────────────────────────────────── */}
            <Col xs={24} lg={16}>
              <Flex vertical gap={24}>
                {/* Company Details */}
                <Card
                  title={
                    <Space>
                      <InfoCircleOutlined /> Company Details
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
                        rules={[{ required: true, whitespace: true, min: 2, max: 100 }]}
                      >
                        <Input maxLength={100} />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="city"
                        label="City"
                        rules={[{ required: true, whitespace: true, min: 2, max: 100 }]}
                      >
                        <Input maxLength={100} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="address" label="Office Address" rules={[{ validator: (_, value) => !value?.trim() || (value.trim().length >= 2 && value.length <= 300) ? Promise.resolve() : Promise.reject(new Error(value.trim().length < 2 ? "Address must be at least 2 characters" : "Address must be 300 characters or fewer")) }]}>
                        <Input.TextArea rows={2} maxLength={300} />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="gmapLink" label="Google Maps Link" rules={[{ validator: (_, value) => !value || isGoogleMapsUrl(value) ? Promise.resolve() : Promise.reject(new Error("Use a secure Google Maps link")) }]}>
                        <Input
                          prefix={<GlobalOutlined />}
                          maxLength={2048}
                          placeholder="https://maps.app.goo.gl/…"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Card>

                {/* Contact Person */}
                <Card
                  title={
                    <Space>
                      <UserOutlined /> Contact Person
                    </Space>
                  }
                  bordered={false}
                  style={{ borderRadius: 12 }}
                >
                  <Row gutter={16}>
                    <Col span={24}>
                      <Form.Item
                        name="pocName"
                        label="POC Name"
                        rules={[{ required: true, whitespace: true, min: 2, max: 100 }]}
                      >
                        <Input maxLength={100} />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="pocPhone"
                        label="Mobile Number"
                        rules={[{ required: true }, { validator: (_, value) => !value || normalizeCustomerIndianMobile(value) ? Promise.resolve() : Promise.reject(new Error("Enter a valid Indian mobile number")) }]}
                      >
                        <Input maxLength={18} placeholder="+91 98765 43210" />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="pocEmail"
                        label="Email Address"
                        rules={[{ required: true, type: "email" }, { max: 254 }]}
                      >
                        <Input maxLength={254} />
                      </Form.Item>
                    </Col>
                  </Row>
                </Card>
              </Flex>
            </Col>

            {/* ── Right: Status ────────────────────────────────────────── */}
            <Col xs={24} lg={8}>
              <Flex vertical gap={24}>
                <Card
                  title={
                    <Space>
                      <SettingOutlined /> Settings
                    </Space>
                  }
                  bordered={false}
                  style={{ borderRadius: 12 }}
                >
                  <Form.Item
                    name="isActive"
                    label="Active"
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Card>
              </Flex>
            </Col>
          </Row>

          <Divider />
          <Flex justify="flex-end" gap="middle" style={{ paddingBottom: 40 }}>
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
              loading={isUpdating}
              icon={<SaveOutlined />}
              style={{ background: PRIMARY_COLOR, borderColor: PRIMARY_COLOR }}
            >
              Save Changes
            </Button>
          </Flex>
        </Form>
      </PageShell>
    </AppLayout>
  );
}
