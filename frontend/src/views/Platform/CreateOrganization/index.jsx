import {
  Form,
  Input,
  Button,
  Card,
  Row,
  Col,
  Typography,
  Select,
  DatePicker,
} from "antd";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";
import {
  useCreateOrganizationMutation,
  useListPlansQuery,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { availablePlanPeriods, hasPlatformPlanPrice, isPlatformCustomPlan, platformProvisioningOptions, platformPeriodOptions } from "@helpers/platformPlanPricing";
import PlatformPlanPriceSummary, { renderPlatformPlanOption } from "@components/PlatformPlanPriceSummary";
import {
  normalizeSlug,
  normalizeSlugInput,
  SLUG_PATTERN,
  SLUG_HINT,
} from "@helpers/orgSlug";

const { Text } = Typography;
const PRIMARY = "#701a40";

export default function CreateOrganization() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();
  const billingInterval = Form.useWatch("billingInterval", form) ?? "monthly";
  const currency = "INR";
  const selectedCode = Form.useWatch("planCode", form);

  const { data: plansRes, isLoading: plansLoading } = useListPlansQuery();
  const [createOrganization, { isLoading }] = useCreateOrganizationMutation();

  const plans = (plansRes?.data ?? []).filter((p) => p.isActive !== false);
  const planOptions = platformProvisioningOptions(plans, currency);
  const customSelected = isPlatformCustomPlan({ code: selectedCode });
  const selectedPlan = plans.find(p => p.code === selectedCode);
  const periods = availablePlanPeriods(selectedPlan, currency);

  const onFinish = async (values) => {
    try {
      const slug = normalizeSlug(values.slug);
      await createOrganization({
        name: values.name.trim(),
        slug,
        planCode: values.planCode,
        billingInterval: customSelected ? "monthly" : values.billingInterval,
        currency,
        billingMode: customSelected ? "platform_managed" : "unpaid",
        billingCountry: "IN",
        subscriptionEndsOn: customSelected && values.subscriptionEndsOn
          ? values.subscriptionEndsOn.toISOString()
          : null,
        adminName: values.adminName.trim(),
        adminEmail: values.adminEmail.toLowerCase().trim(),
        adminPhone: values.adminPhone.trim(),
        adminPassword: values.adminPassword,
      }).unwrap();

      notify("success", {
        message: "Organization created",
        description: `Org admin login: ${Constants.orgLoginPath(slug)}`,
      });
      navigate(Constants.Paths.PLATFORM_COMPANIES);
    } catch (err) {
      notify("error", {
        message: "Creation failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  return (
    <AppLayout>
      <PageShell
        title="New Company"
        subtitle="Provision a tenant and its org admin account"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_COMPANIES}
      >
        <Card>
          <Form
            form={form}
            layout="vertical"
            initialValues={{ billingInterval: "monthly" }}
            onFinish={onFinish}
            requiredMark="optional"
          >
            <Text
              strong
              style={{
                display: "block",
                marginBottom: 16,
                color: PRIMARY,
              }}
            >
              Organization
            </Text>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="name"
                  label="Organization name"
                  rules={[
                    { required: true, message: "Name is required" },
                    { min: 2, max: 120 },
                  ]}
                >
                  <Input placeholder="Acme Support" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="slug"
                  label="Slug"
                  extra={SLUG_HINT}
                  rules={[
                    { required: true, message: "Slug is required" },
                    {
                      pattern: SLUG_PATTERN,
                      message: SLUG_HINT,
                    },
                  ]}
                  getValueFromEvent={(e) => normalizeSlugInput(e.target.value)}
                >
                  <Input
                    placeholder="acme-support"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="planCode"
                  label="Plan"
                  dependencies={["billingInterval"]}
                  rules={[
                    { required: true, message: "Select a plan" },
                    { validator: (_, code) => !code || hasPlatformPlanPrice(plans.find(p => p.code === code), currency, billingInterval)
                      ? Promise.resolve() : Promise.reject(new Error("Select a plan with a price for this period and currency.")) },
                  ]}
                >
                  <Select
                    placeholder="Select plan"
                    options={planOptions}
                    optionRender={renderPlatformPlanOption}
                    listHeight={360}
                    loading={plansLoading}
                    onChange={(code) => {
                      const plan = plans.find(p => p.code === code);
                      const custom = isPlatformCustomPlan(plan);
                      const available = availablePlanPeriods(plan, currency);
                      form.setFieldsValue({
                        billingInterval: custom || available.includes(billingInterval) ? billingInterval : available[0],
                        subscriptionEndsOn: custom ? dayjs().add(1, "year") : null,
                      });
                    }}
                  />
                </Form.Item>
              </Col>
              {!customSelected && <Col xs={24} md={12}>
                {selectedCode ? <Form.Item name="billingInterval" label="Billing period" rules={[{ required: true }]}>
                  <Select options={platformPeriodOptions(selectedPlan, currency)} />
                </Form.Item> : <Form.Item label="Billing period">
                  <Select disabled placeholder="Select a plan first" />
                </Form.Item>}
              </Col>}
              {customSelected && <Col xs={24} md={12}>
                <Form.Item
                  name="subscriptionEndsOn"
                  label="Validity end date"
                  rules={[{ required: true, message: "Select a validity end date" }]}
                >
                  <DatePicker
                    style={{ width: "100%" }}
                    placeholder="Select expiration date"
                    format="DD MMM YYYY"
                    disabledDate={date => !date.isAfter(dayjs(), "day")}
                  />
                </Form.Item>
              </Col>}
              {selectedCode && !customSelected && periods.includes(billingInterval) && <Col span={24}>
                <PlatformPlanPriceSummary planCode={selectedCode} billingInterval={billingInterval} currency={currency} country="IN" />
              </Col>}
            </Row>

            <Text
              strong
              style={{
                display: "block",
                margin: "8px 0 16px",
                color: PRIMARY,
              }}
            >
              Org Admin
            </Text>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="adminName"
                  label="Admin name"
                  rules={[{ required: true, message: "Admin name is required" }]}
                >
                  <Input placeholder="Jane Doe" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="adminEmail"
                  label="Admin email"
                  rules={[
                    { required: true, message: "Email is required" },
                    { type: "email" },
                  ]}
                >
                  <Input placeholder="admin@acme.com" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="adminPhone"
                  label="Admin phone"
                  rules={[
                    { required: true, message: "Phone is required" },
                    {
                      pattern: /^[6-9]\d{9}$/,
                      message: "10-digit Indian mobile number",
                    },
                  ]}
                >
                  <Input placeholder="9876543210" maxLength={10} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="adminPassword"
                  label="Admin password"
                  rules={[
                    { required: true, message: "Password is required" },
                    { min: 8, message: "At least 8 characters" },
                  ]}
                >
                  <Input.Password placeholder="Minimum 8 characters" />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item style={{ marginTop: 8, marginBottom: 0 }}>
              <Button
                type="primary"
                htmlType="submit"
                loading={isLoading}
                style={{ background: PRIMARY, minWidth: 160 }}
              >
                Create Organization
              </Button>
            </Form.Item>
          </Form>
        </Card>
      </PageShell>
    </AppLayout>
  );
}
