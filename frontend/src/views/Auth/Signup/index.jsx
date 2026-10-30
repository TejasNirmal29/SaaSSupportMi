import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Col, Divider, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Spin, Tabs, Tag, Typography, message } from "antd";
import { ArrowLeftOutlined, BankOutlined, LockOutlined, MailOutlined, PhoneOutlined, UserOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  useGetPublicPlansQuery,
  useStartPublicSignupMutation,
  useSubmitEnterpriseQuoteMutation,
  useVerifyPublicSignupMutation,
} from "@redux/api/publicApi";
import { normalizeSlug, normalizeSlugInput, SLUG_PATTERN } from "@helpers/orgSlug";
import { AuthFooter, AuthHeader } from "@components/AuthLoginLayout";
import Helpers from "@helpers/common";

const { Text, Title, Paragraph } = Typography;

function money(value, currency) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: currency === "JPY" ? 0 : 2 }).format(value ?? 0);
}

function subscriptionTax(base, currency, country) {
  const scale = currency === "JPY" ? 1 : 100;
  const baseMinor = Math.round(Number(base || 0) * scale);
  const rateBps = String(country || "").trim().toUpperCase() === "IN" ? 1800 : 0;
  const taxMinor = Math.round(baseMinor * rateBps / 10000);
  return { base: baseMinor / scale, rateBps, tax: taxMinor / scale, total: (baseMinor + taxMinor) / scale };
}

async function loadCheckout() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Razorpay checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

export default function SignupPage() {
  const [form] = Form.useForm();
  const watchedPlanCode = Form.useWatch("planCode", form);
  const watchedBillingCountry = Form.useWatch("billingCountry", form);
  const navigate = useNavigate();
  const { data: plansResponse, isLoading: loadingPlans, isError } = useGetPublicPlansQuery();
  const [startSignup, { isLoading: starting }] = useStartPublicSignupMutation();
  const [verifySignup] = useVerifyPublicSignupMutation();
  const [submitQuote, { isLoading: submittingQuote }] = useSubmitEnterpriseQuoteMutation();
  const [selectedPlan, setSelectedPlan] = useState("");
  const [signupStep, setSignupStep] = useState("plan");
  const [billingInterval, setBillingInterval] = useState("monthly");
  const [currency, setCurrency] = useState("INR");
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteForm] = Form.useForm();
  const [complete, setComplete] = useState(null);
  const plans = useMemo(() => plansResponse?.data ?? [], [plansResponse]);
  const standardPlans = plans.filter((plan) => plan.code !== "ENTERPRISE");
  const enterprisePlan = plans.find((plan) => plan.code === "ENTERPRISE");
  const availableCurrencies = [...new Set(standardPlans.flatMap((plan) => (plan.prices ?? []).filter((p) => p.billingInterval === billingInterval).map((p) => p.currency)))];
  const activePlans = standardPlans;

  useEffect(() => {
    if (!form.getFieldValue("planCode") && activePlans.length) {
      form.setFieldValue("planCode", activePlans[0].code);
    }
  }, [form, activePlans]);

  useEffect(() => {
    if (!availableCurrencies.includes(currency)) setCurrency(availableCurrencies[0] ?? "INR");
  }, [availableCurrencies.join(","), currency]);

  const onFinish = async (values) => {
    setSelectedPlan(values.planCode);
    try {
      await loadCheckout();
      const response = await startSignup({
        organizationName: values.organizationName.trim(),
        organizationSlug: normalizeSlug(values.organizationSlug),
        adminName: values.adminName.trim(),
        adminEmail: values.adminEmail.trim().toLowerCase(),
        adminPhone: values.adminPhone.trim(),
        password: values.password,
        planCode: values.planCode,
        billingCountry: values.billingCountry.trim().toUpperCase(),
        billingState: values.billingState?.trim(),
        gstin: values.gstin?.trim(),
        currency,
        billingInterval,
      }).unwrap();
      const checkout = response?.data;
      if (!checkout?.subscriptionId || !checkout?.keyId) throw new Error("Checkout details were incomplete.");
      const modal = new window.Razorpay({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: "SupportMi",
        description: `${checkout.plan.name}: ${money(checkout.plan.grossAmount, currency)} ${billingInterval}${checkout.plan.taxRateBps ? ` incl. GST (${checkout.plan.taxRateBps / 100}%)` : ""}${checkout.trialDays ? ` • ${checkout.trialDays}-day trial` : ""}`,
        prefill: checkout.prefill,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            const verified = await verifySignup({
              signupId: checkout.signupId,
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySubscriptionId: payment.razorpay_subscription_id,
              razorpaySignature: payment.razorpay_signature,
            }).unwrap();
            setComplete(verified?.data);
            setSelectedPlan("");
          } catch (error) {
            message.error(Helpers.errorHandler(error));
          }
        },
        modal: { ondismiss: () => setSelectedPlan("") },
      });
      modal.on("payment.failed", (event) => message.error(event?.error?.description || "Payment authorization failed. Please try again."));
      modal.open();
    } catch (error) {
      setSelectedPlan("");
      message.error(Helpers.errorHandler(error));
    }
  };

  const onQuote = async (values) => {
    try {
      await submitQuote({ ...values, billingInterval, currency }).unwrap();
      setQuoteOpen(false);
      quoteForm.resetFields();
      message.success("Enterprise quote request sent. SupportMi will contact you.");
    } catch (error) { message.error(Helpers.errorHandler(error)); }
  };

  const onContinueToDetails = async () => {
    try {
      const values = await form.validateFields(["planCode"]);
      const plan = standardPlans.find((item) => item.code === values.planCode);
      if (!plan?.prices?.some((item) => item.currency === currency && item.billingInterval === billingInterval)) {
        message.error(`A ${currency} ${billingInterval} price is not configured for this plan yet.`);
        return;
      }
      setSignupStep("details");
    } catch { /* Keep the customer on the plan step until a plan is selected. */ }
  };

  if (complete?.organization?.slug) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20, background: "#f8fafc" }}>
        <Card style={{ width: "100%", maxWidth: 480, borderRadius: 16 }}>
          <AuthHeader title="Workspace created" subtitle="Your Razorpay subscription was verified." />
          <Alert type="success" showIcon message={complete.organization.name} description={`Admin account: ${complete.adminEmail}`} />
          <Button type="primary" block size="large" style={{ marginTop: 20, background: "#701a40" }} onClick={() => navigate(`/auth/org/${complete.organization.slug}`, { replace: true })}>
            Continue to sign in
          </Button>
          <AuthFooter />
        </Card>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100dvh", padding: "28px 16px", background: "#f8fafc" }}>
      <div style={{ maxWidth: 1020, margin: "0 auto" }}>
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate("/auth/login")}>Back to sign in</Button>
        <Card style={{ marginTop: 12, borderRadius: 16 }}>
          <AuthHeader title="Create your SupportMi workspace" subtitle="Choose a plan, create your organization, and authorize recurring billing securely with Razorpay." />
          {loadingPlans ? <div style={{ textAlign: "center", padding: 32 }}><Spin /></div> : isError ? <Alert type="error" showIcon message="Could not load plans" description="Refresh the page and try again." /> : (
            <Form form={form} layout="vertical" onFinish={onFinish} initialValues={{ planCode: standardPlans[0]?.code, billingCountry: "IN" }}>
              {signupStep === "plan" ? <>
              <Title level={4}>Step 1 · Choose a plan</Title>
              <Space wrap style={{ marginBottom: 16 }}>
                <Tabs activeKey={billingInterval} onChange={setBillingInterval} items={[{ key: "monthly", label: "Monthly" }, { key: "yearly", label: "Yearly" }]} />
                <Select aria-label="Billing currency" value={currency} onChange={setCurrency} options={["INR", "USD", "EUR", "GBP", "JPY"].map((code) => ({ value: code, label: code }))} />
              </Space>
              <Form.Item name="planCode" rules={[{ required: true, message: "Choose a plan" }]}>
                <Radio.Group style={{ width: "100%" }}>
                  <Row gutter={[12, 12]}>
                    {activePlans.map((plan) => {
                      const price = plan.prices?.find((item) => item.currency === currency && item.billingInterval === billingInterval);
                      const features = [
                        [`${plan.maxAgents == null ? "Unlimited" : `Up to ${plan.maxAgents}`} users/technicians`, true],
                        [`${plan.maxOrgAdmins == null ? "Customized" : `${plan.maxOrgAdmins}`} super admins`, true],
                        [`${plan.maxTicketsMonth == null ? "Unlimited" : plan.maxTicketsMonth} tickets / month`, true],
                        [`${plan.maxContacts ?? "Unlimited"} customers`, true],
                        [`${plan.storageMb == null ? "Custom" : `${plan.storageMb / 1024} GB`} secure storage`, true],
                        ["Multi-branch management", plan.featureMultiBranch],
                        ["Service tickets & technician assignment", plan.featureTicketing && plan.featureAssignAgents],
                        [plan.code === "BASIC" ? "Basic reports" : plan.code === "ENTERPRISE" ? "Performance & smart reports" : "Performance & basic reports", plan.featureReports],
                        ["Email notifications", plan.featureEmailNotifications],
                        ["Role-based access", plan.featureRbac],
                        ["MFA security", plan.featureMfa],
                        ["Audit logs", plan.featureAuditLogs],
                        ["Live chat", plan.featureLiveChat],
                      ];
                      return (
                      <Col xs={24} md={8} key={plan.id}>
                        <Radio value={plan.code} style={{ width: "100%" }}>
                          <Card size="small" style={{ borderRadius: 12, minHeight: 400 }}>
                            <Title level={5} style={{ marginTop: 0 }}>{plan.name}</Title>
                            <Title level={3} style={{ margin: "6px 0" }}>{price ? money(Number(price.amount), currency) : "Price pending"}<Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}> / {billingInterval === "yearly" ? "year" : "month"}</Text></Title>
                            {price && <Text type="secondary">Base price; GST depends on billing country.</Text>}
                            {plan.trialDays > 0 && <Text type="success">Up to {plan.trialDays}-day free trial for eligible new accounts</Text>}
                            <Paragraph type="secondary" style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}>{plan.description}</Paragraph>
                            <Divider style={{ margin: "12px 0" }} />
                            <Space direction="vertical" size={4}>{features.map(([label, included]) => <Text key={label} type={included ? undefined : "secondary"}>{included ? "✓" : "—"} {label}</Text>)}</Space>
                            {!price && <Tag color="orange" style={{ marginTop: 12 }}>Set price in Platform → Plans</Tag>}
                          </Card>
                        </Radio>
                      </Col>
                    ); })}
                  </Row>
                </Radio.Group>
              </Form.Item>
              {enterprisePlan && <Card style={{ marginTop: 12, borderRadius: 12 }}>
                <Row gutter={[20, 16]} align="middle">
                  <Col xs={24} md={15}>
                    <Title level={4} style={{ marginTop: 0, marginBottom: 4 }}>Enterprise — customized quote</Title>
                    <Paragraph type="secondary" style={{ marginBottom: 12 }}>{enterprisePlan.description}</Paragraph>
                    <Space wrap size={[16, 8]}>
                      <Text>{enterprisePlan.maxAgents == null ? "Unlimited" : `Up to ${enterprisePlan.maxAgents}`} users/technicians</Text>
                      <Text>{enterprisePlan.maxOrgAdmins == null ? "Customized" : enterprisePlan.maxOrgAdmins} super admins</Text>
                      <Text>{enterprisePlan.maxTicketsMonth == null ? "Unlimited" : enterprisePlan.maxTicketsMonth} tickets / month</Text>
                      <Text>{enterprisePlan.storageMb == null ? "Customized" : `${enterprisePlan.storageMb / 1024} GB`} secure storage</Text>
                    </Space>
                    <Divider style={{ margin: "12px 0" }} />
                    <Row gutter={[8, 6]}>
                      {[
                        ["Manage customers", true],
                        ["Multi-branch management", enterprisePlan.featureMultiBranch],
                        ["Service tickets & technician assignment", enterprisePlan.featureTicketing && enterprisePlan.featureAssignAgents],
                        ["Performance & smart reports", enterprisePlan.featureReports],
                        ["Email notifications", enterprisePlan.featureEmailNotifications],
                        ["Audit logs", enterprisePlan.featureAuditLogs],
                        ["Role-based access", enterprisePlan.featureRbac],
                        ["MFA security", enterprisePlan.featureMfa],
                        ["Live chat", enterprisePlan.featureLiveChat],
                      ].map(([label, included]) => <Col xs={24} sm={12} key={label}><Text type={included ? undefined : "secondary"}>{included ? "✓" : "—"} {label}</Text></Col>)}
                    </Row>
                  </Col>
                  <Col xs={24} md={9}>
                    <Button type="primary" block onClick={() => setQuoteOpen(true)} style={{ background: "#701a40" }}>Request Enterprise quote</Button>
                    <Text type="secondary" style={{ display: "block", marginTop: 8, textAlign: "center" }}>Custom pricing and limits</Text>
                  </Col>
                </Row>
              </Card>}

              <Button type="primary" size="large" block onClick={onContinueToDetails} style={{ height: 48, marginTop: 20, background: "#701a40" }}>
                Continue with {standardPlans.find((plan) => plan.code === form.getFieldValue("planCode"))?.name ?? "selected plan"}
              </Button>
              </> : <>
              <Space style={{ marginBottom: 16 }}>
                <Button icon={<ArrowLeftOutlined />} onClick={() => setSignupStep("plan")}>Back to plans</Button>
                <Text type="secondary">Step 2 · Create your workspace</Text>
              </Space>
              <Card size="small" style={{ marginBottom: 20, background: "#faf7f9", borderColor: "#ead9e2" }}>
                {(() => {
                  const selected = standardPlans.find((plan) => plan.code === watchedPlanCode);
                  const selectedPrice = selected?.prices?.find((item) => item.currency === currency && item.billingInterval === billingInterval);
                  const breakdown = subscriptionTax(selectedPrice?.amount, currency, watchedBillingCountry);
                  const trialDays = selected?.trialDays ?? 0;
                  const firstChargeDate = new Date(Date.now() + trialDays * 86400000);
                  return <Space direction="vertical" size={2}>
                    <Text strong>{selected?.name} plan price breakdown</Text>
                    <Text>Base price: {money(breakdown.base, currency)} / {billingInterval === "yearly" ? "year" : "month"}</Text>
                    <Text>{breakdown.rateBps ? `GST (${breakdown.rateBps / 100}%): ${money(breakdown.tax, currency)}` : "GST: Not applicable under the India GST rule for this billing country"}</Text>
                    <Text strong>Total recurring charge: {money(breakdown.total, currency)} / {billingInterval === "yearly" ? "year" : "month"}</Text>
                    {trialDays > 0 ? <Text type="secondary">Mandate authorization happens now. If your account is eligible for the trial, the first scheduled charge is on or around {firstChargeDate.toLocaleDateString()}; otherwise billing begins after authorization.</Text> : <Text type="secondary">Billing begins after authorization.</Text>}
                  </Space>;
                })()}
              </Card>

              <Title level={4} style={{ marginTop: 22 }}>Organization details</Title>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item name="organizationName" label="Organization name" rules={[{ required: true, min: 2, max: 120 }]}>
                    <Input size="large" prefix={<BankOutlined />} onChange={(event) => { if (!form.isFieldTouched("organizationSlug")) form.setFieldValue("organizationSlug", normalizeSlugInput(event.target.value)); }} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="organizationSlug" label="Workspace address" rules={[{ required: true }, { pattern: SLUG_PATTERN, message: "Use lowercase letters, numbers, and hyphens" }]}>
                    <Input size="large" addonBefore="supportmi /" onChange={(event) => form.setFieldValue("organizationSlug", normalizeSlugInput(event.target.value))} />
                  </Form.Item>
                </Col>
              </Row>

              <Title level={4} style={{ marginTop: 8 }}>Administrator account</Title>
              <Title level={5} style={{ marginTop: 8 }}>Billing tax details</Title>
              <Row gutter={16}>
                <Col xs={24} md={8}><Form.Item name="billingCountry" label="Billing country code" rules={[{ required: true }, { pattern: /^[A-Za-z]{2}$/, message: "Enter a two-letter country code, such as IN or US" }]}><Input size="large" maxLength={2} onChange={(event) => form.setFieldValue("billingCountry", event.target.value.toUpperCase())} /></Form.Item></Col>
                <Col xs={24} md={8}><Form.Item name="billingState" label="Billing state / region"><Input size="large" maxLength={100} /></Form.Item></Col>
                <Col xs={24} md={8}><Form.Item name="gstin" label="GSTIN (optional)"><Input size="large" maxLength={20} /></Form.Item></Col>
              </Row>
              <Text type="secondary" style={{ display: "block", marginBottom: 12 }}>India GST at 18% is applied when the billing country is India. Tax rules for other countries are not configured.</Text>
              <Row gutter={16}>
                <Col xs={24} md={12}><Form.Item name="adminName" label="Full name" rules={[{ required: true, min: 2, max: 100 }]}><Input size="large" prefix={<UserOutlined />} /></Form.Item></Col>
                <Col xs={24} md={12}><Form.Item name="adminEmail" label="Email" rules={[{ required: true, type: "email" }]}><Input size="large" prefix={<MailOutlined />} /></Form.Item></Col>
                <Col xs={24} md={12}><Form.Item name="adminPhone" label="Mobile number" rules={[{ required: true, pattern: /^[6-9]\d{9}$/, message: "Enter a valid 10-digit Indian mobile number" }]}><Input size="large" prefix={<PhoneOutlined />} maxLength={10} /></Form.Item></Col>
                <Col xs={24} md={12}><Form.Item name="password" label="Password" rules={[{ required: true, min: 8, max: 72 }]}><Input.Password size="large" prefix={<LockOutlined />} /></Form.Item></Col>
              </Row>
              <Form.Item name="confirmPassword" label="Confirm password" dependencies={["password"]} rules={[{ required: true }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("password") === value ? Promise.resolve() : Promise.reject(new Error("Passwords do not match")); } })]}>
                <Input.Password size="large" prefix={<LockOutlined />} />
              </Form.Item>
              <Alert type="info" showIcon style={{ marginBottom: 18 }} message="Your organization and admin account are created after Razorpay verifies the subscription authorization." />
              <Button type="primary" size="large" htmlType="submit" block loading={starting} disabled={!plans.length || !activePlans.find((p) => p.code === form.getFieldValue("planCode"))?.prices?.some((p) => p.currency === currency && p.billingInterval === billingInterval)} style={{ height: 48, background: "#701a40" }}>
                {selectedPlan ? "Opening secure checkout…" : "Create workspace & continue to checkout"}
              </Button>
              </>}
            </Form>
          )}
        </Card>
        <Modal title="Request an Enterprise quote" open={quoteOpen} onCancel={() => setQuoteOpen(false)} footer={null} destroyOnClose>
          <Form form={quoteForm} layout="vertical" onFinish={onQuote}>
            <Form.Item name="organizationName" label="Organization" rules={[{ required: true, min: 2 }]}><Input /></Form.Item>
            <Form.Item name="contactName" label="Contact name" rules={[{ required: true, min: 2 }]}><Input /></Form.Item>
            <Form.Item name="contactEmail" label="Work email" rules={[{ required: true, type: "email" }]}><Input /></Form.Item>
            <Form.Item name="phone" label="Mobile number" rules={[{ required: true, pattern: /^[6-9]\d{9}$/ }]}><Input maxLength={10} /></Form.Item>
            <Row gutter={12}><Col span={12}><Form.Item name="requestedUsers" label="Users" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col><Col span={12}><Form.Item name="requestedAdmins" label="Super admins" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col></Row>
            <Row gutter={12}><Col span={12}><Form.Item name="expectedTicketsPerMonth" label="Tickets per month" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col><Col span={12}><Form.Item name="requestedStorageGb" label="Storage (GB)" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col></Row>
            <Form.Item name="requirements" label="Requirements"><Input.TextArea maxLength={2000} rows={3} /></Form.Item>
            <Button type="primary" htmlType="submit" loading={submittingQuote} block>Send quote request</Button>
          </Form>
        </Modal>
      </div>
    </div>
  );
}
