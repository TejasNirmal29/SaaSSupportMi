// import { useEffect, useMemo, useState } from "react";
// import { Alert, Button, Card, Col, Divider, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Spin, Tabs, Tag, Typography, message } from "antd";
// import { ArrowLeftOutlined, BankOutlined, LockOutlined, MailOutlined, PhoneOutlined, UserOutlined } from "@ant-design/icons";
// import { useNavigate } from "react-router-dom";
// import {
//   useGetPublicPlansQuery,
//   useStartPublicSignupMutation,
//   useSubmitEnterpriseQuoteMutation,
//   useVerifyPublicSignupMutation,
// } from "@redux/api/publicApi";
// import { normalizeSlug, normalizeSlugInput, SLUG_PATTERN } from "@helpers/orgSlug";
// import { COUNTRY_OPTIONS } from "@helpers/countries";
// import { AuthFooter, AuthHeader } from "@components/AuthLoginLayout";
// import Helpers from "@helpers/common";

// const { Text, Title, Paragraph } = Typography;

// function money(value, currency) {
//   return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: currency === "JPY" ? 0 : 2 }).format(value ?? 0);
// }

// async function loadCheckout() {
//   if (window.Razorpay) return;
//   await new Promise((resolve, reject) => {
//     const script = document.createElement("script");
//     script.src = "https://checkout.razorpay.com/v1/checkout.js";
//     script.onload = resolve;
//     script.onerror = () => reject(new Error("Razorpay checkout could not be loaded."));
//     document.body.appendChild(script);
//   });
// }

// export default function SignupPage() {
//   const [form] = Form.useForm();
//   const watchedPlanCode = Form.useWatch("planCode", form);
//   const [checkoutPlanCode, setCheckoutPlanCode] = useState("");
//   const selectedPlanCode = watchedPlanCode ?? checkoutPlanCode ?? form.getFieldValue("planCode");
//   const navigate = useNavigate();
//   const { data: plansResponse, isLoading: loadingPlans, isError } = useGetPublicPlansQuery();
//   const [startSignup, { isLoading: starting }] = useStartPublicSignupMutation();
//   const [verifySignup] = useVerifyPublicSignupMutation();
//   const [submitQuote, { isLoading: submittingQuote }] = useSubmitEnterpriseQuoteMutation();
//   const [selectedPlan, setSelectedPlan] = useState("");
//   const [signupStep, setSignupStep] = useState("plan");
//   const [billingInterval, setBillingInterval] = useState("monthly");
//   const [currency, setCurrency] = useState("INR");
//   const [quoteOpen, setQuoteOpen] = useState(false);
//   const [quoteForm] = Form.useForm();
//   const [complete, setComplete] = useState(null);
//   const plans = useMemo(() => plansResponse?.data ?? [], [plansResponse]);
//   const standardPlans = plans;
//   const availableCurrencies = [...new Set(standardPlans.flatMap((plan) => (plan.prices ?? []).filter((p) => p.billingInterval === billingInterval).map((p) => p.currency)))];
//   const activePlans = standardPlans;

//   useEffect(() => {
//     if (!form.getFieldValue("planCode") && activePlans.length) {
//       form.setFieldValue("planCode", activePlans[0].code);
//       setCheckoutPlanCode(activePlans[0].code);
//     }
//   }, [form, activePlans]);

//   useEffect(() => {
//     if (!availableCurrencies.includes(currency)) setCurrency(availableCurrencies[0] ?? "INR");
//   }, [availableCurrencies.join(","), currency]);

//   const onFinish = async (values) => {
//     const planCode = values.planCode ?? checkoutPlanCode;
//     if (!planCode) {
//       message.error("Choose a plan before starting checkout.");
//       return;
//     }
//     setSelectedPlan(planCode);
//     try {
//       await loadCheckout();
//       const response = await startSignup({
//         organizationName: values.organizationName.trim(),
//         organizationSlug: normalizeSlug(values.organizationSlug),
//         adminName: values.adminName.trim(),
//         adminEmail: values.adminEmail.trim().toLowerCase(),
//         adminPhone: values.adminPhone.trim(),
//         password: values.password,
//         planCode,
//         billingCountry: values.billingCountry.trim().toUpperCase(),
//         billingState: values.billingState?.trim(),
//         gstin: values.gstin?.trim(),
//         currency,
//         billingInterval,
//       }).unwrap();
//       const checkout = response?.data;
//       if (checkout?.completed && checkout?.organization?.slug) {
//         setComplete(checkout);
//         setSelectedPlan("");
//         return;
//       }
//       if (!checkout?.subscriptionId || !checkout?.keyId) throw new Error("Checkout details were incomplete.");
//       const modal = new window.Razorpay({
//         key: checkout.keyId,
//         subscription_id: checkout.subscriptionId,
//         name: "SupportMi",
//         description: `${checkout.plan.name}: ${money(checkout.plan.price, currency)} base${checkout.plan.taxRateBps ? ` + GST ${money(checkout.plan.taxAmount, currency)}` : ""} = ${money(checkout.plan.grossAmount, currency)} recurring / ${billingInterval === "yearly" ? "year" : "month"}${checkout.trialDays ? ` • ${checkout.trialDays}-day trial` : ""}. Razorpay may show a separate mandate verification amount.`,
//         prefill: checkout.prefill,
//         theme: { color: "#701a40" },
//         handler: async (payment) => {
//           try {
//             const verified = await verifySignup({
//               signupId: checkout.signupId,
//               razorpayPaymentId: payment.razorpay_payment_id,
//               razorpaySubscriptionId: payment.razorpay_subscription_id,
//               razorpaySignature: payment.razorpay_signature,
//             }).unwrap();
//             setComplete(verified?.data);
//             setSelectedPlan("");
//           } catch (error) {
//             message.error(Helpers.errorHandler(error));
//             setSelectedPlan("");
//           }
//         },
//         modal: { ondismiss: () => setSelectedPlan("") },
//       });
//       modal.on("payment.failed", (event) => message.error(event?.error?.description || "Payment authorization failed. Please try again."));
//       modal.open();
//     } catch (error) {
//       setSelectedPlan("");
//       message.error(Helpers.errorHandler(error));
//     }
//   };

//   const onQuote = async (values) => {
//     try {
//       await submitQuote({ ...values, billingInterval, currency }).unwrap();
//       setQuoteOpen(false);
//       quoteForm.resetFields();
//       message.success("Enterprise quote request sent. SupportMi will contact you.");
//     } catch (error) { message.error(Helpers.errorHandler(error)); }
//   };

//   const onContinueToDetails = async () => {
//     try {
//       const values = await form.validateFields(["planCode"]);
//       const plan = standardPlans.find((item) => item.code === (values.planCode ?? checkoutPlanCode));
//       if (plan?.code === "ENTERPRISE") {
//         setCheckoutPlanCode(plan.code);
//         setQuoteOpen(true);
//         return;
//       }
//       if (!plan?.prices?.some((item) => item.currency === currency && item.billingInterval === billingInterval)) {
//         message.error(`A ${currency} ${billingInterval} price is not configured for this plan yet.`);
//         return;
//       }
//       setCheckoutPlanCode(plan.code);
//       setSignupStep("details");
//     } catch { /* Keep the customer on the plan step until a plan is selected. */ }
//   };

//   if (complete?.organization?.slug) {
//     return (
//       <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20, background: "#f8fafc" }}>
//         <Card style={{ width: "100%", maxWidth: 480, borderRadius: 16 }}>
//           <AuthHeader title="Workspace created" subtitle="Your Razorpay subscription was verified." />
//           <Alert type="success" showIcon message={complete.organization.name} description={`Admin account: ${complete.adminEmail}`} />
//           <Button type="primary" block size="large" style={{ marginTop: 20, background: "#701a40" }} onClick={() => navigate(`/auth/org/${complete.organization.slug}`, { replace: true })}>
//             Continue to sign in
//           </Button>
//           <AuthFooter />
//         </Card>
//       </div>
//     );
//   }

//   return (
//     <div style={{ minHeight: "100dvh", padding: "28px 16px", background: "#f8fafc" }}>
//       <div style={{ maxWidth: 1020, margin: "0 auto" }}>
//         <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate("/auth/login")}>Back to sign in</Button>
//         <Card style={{ marginTop: 12, borderRadius: 16 }}>
//           <AuthHeader title="Create your SupportMi workspace" subtitle="Choose a plan, create your organization, and authorize recurring billing securely with Razorpay." />
//           {loadingPlans ? <div style={{ textAlign: "center", padding: 32 }}><Spin /></div> : isError ? <Alert type="error" showIcon message="Could not load plans" description="Refresh the page and try again." /> : (
//             <Form form={form} layout="vertical" autoComplete="off" onFinish={onFinish} initialValues={{ planCode: standardPlans[0]?.code, billingCountry: "IN" }}>
//               {signupStep === "plan" ? <>
//               <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "nowrap", marginBottom: 16 }}>
//                 <Title level={4} style={{ margin: 0, flex: "0 0 auto" }}>Step 1 · Choose a plan</Title>
//                 <Tabs style={{ flex: "0 0 auto" }} tabBarStyle={{ marginBottom: 0 }} activeKey={billingInterval} onChange={setBillingInterval} items={[{ key: "monthly", label: "Monthly" }, { key: "yearly", label: "Yearly" }]} />
//                 {/* Currency selection is temporarily hidden; signup currently uses INR. */}
//                 {/* <Select aria-label="Billing currency" value={currency} onChange={setCurrency} options={["INR", "USD", "EUR", "GBP", "JPY"].map((code) => ({ value: code, label: code }))} /> */}
//               </div>
//               <Form.Item name="planCode" rules={[{ required: true, message: "Choose a plan" }]}>
//                 <Radio.Group style={{ width: "100%" }} onChange={(event) => setCheckoutPlanCode(event.target.value)}>
//                   <Row gutter={[12, 12]}>
//                     {activePlans.map((plan) => {
//                       const price = plan.prices?.find((item) => item.currency === currency && item.billingInterval === billingInterval);
//                       const features = [
//                         [`${plan.maxAgents == null ? "Unlimited" : `Up to ${plan.maxAgents}`} users/technicians`, true],
//                         [`${plan.maxOrgAdmins == null ? "Customized" : `${plan.maxOrgAdmins}`} super admins`, true],
//                         [`${plan.maxTicketsMonth == null ? "Unlimited" : plan.maxTicketsMonth} tickets / month`, true],
//                         [`${plan.maxContacts ?? "Unlimited"} customers`, true],
//                         [`${plan.storageMb == null ? "Custom" : `${plan.storageMb / 1024} GB`} secure storage`, true],
//                         ["Multi-branch management", plan.featureMultiBranch],
//                         ["Service tickets & technician assignment", plan.featureTicketing && plan.featureAssignAgents],
//                         [plan.code === "BASIC" ? "Basic reports" : plan.code === "ENTERPRISE" ? "Performance & smart reports" : "Performance & basic reports", plan.featureReports],
//                         ["Email notifications", plan.featureEmailNotifications],
//                         ["Role-based access", plan.featureRbac],
//                         ["MFA security", plan.featureMfa],
//                         ["Audit logs", plan.featureAuditLogs],
//                         ["Live chat", plan.featureLiveChat],
//                       ];
//                       return (
//                       <Col xs={24} md={8} key={plan.id}>
//                         <Radio value={plan.code} style={{ width: "100%" }}>
//                           <Card size="small" style={{ borderRadius: 12, minHeight: 400 }}>
//                             <Title level={5} style={{ marginTop: 0 }}>{plan.name}</Title>
//                             <Title level={3} style={{ margin: "6px 0" }}>{price ? `${plan.code === "ENTERPRISE" ? "From " : ""}${money(Number(price.amount), currency)}${plan.code === "ENTERPRISE" ? "+" : ""}` : "Price pending"}<Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}> / {billingInterval === "yearly" ? "year" : "month"}</Text></Title>
//                             {price && <Text type="secondary">{plan.code === "ENTERPRISE" ? "Starting base price · excludes GST · final terms by quote" : "Base price · excludes GST"}</Text>}
//                             {billingInterval === "monthly" && plan.trialDays > 0 && <Text type="success">Up to {plan.trialDays}-day free trial for eligible new accounts</Text>}
//                             <Paragraph type="secondary" style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}>{plan.description}</Paragraph>
//                             <Divider style={{ margin: "12px 0" }} />
//                             <Space direction="vertical" size={4}>{features.map(([label, included]) => <Text key={label} type={included ? undefined : "secondary"}>{included ? "✓" : "—"} {label}</Text>)}</Space>
//                             {!price && <Tag color="orange" style={{ marginTop: 12 }}>Set price in Platform → Plans</Tag>}
//                           </Card>
//                         </Radio>
//                       </Col>
//                     ); })}
//                   </Row>
//                 </Radio.Group>
//               </Form.Item>
//               {/* {enterprisePlan && <Space wrap style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
//                 <Text type="secondary">Need custom Enterprise limits or terms?</Text>
//                 <Button type="link" onClick={() => setQuoteOpen(true)} style={{ paddingInline: 0 }}>Request a custom quote</Button>
//               </Space>} */}

//               <Button type="primary" size="large" block onClick={onContinueToDetails} style={{ height: 48, marginTop: 20, background: "#701a40" }}>
//                 {selectedPlanCode === "ENTERPRISE" ? "Request Enterprise quote" : `Continue with ${standardPlans.find((plan) => plan.code === selectedPlanCode)?.name ?? "selected plan"}`}
//               </Button>
//               </> : selectedPlanCode === "ENTERPRISE" ? <>
//                 <Button icon={<ArrowLeftOutlined />} onClick={() => setSignupStep("plan")}>Back to plans</Button>
//                 <Alert type="info" showIcon style={{ marginTop: 16 }} message="Enterprise starts with a quote request" description="We’ll agree the plan price and terms before creating an account or starting a subscription." action={<Button type="primary" onClick={() => setQuoteOpen(true)} style={{ background: "#701a40" }}>Request quote</Button>} />
//               </> : <>
//               <Space style={{ marginBottom: 16 }}>
//                 <Button icon={<ArrowLeftOutlined />} onClick={() => setSignupStep("plan")}>Back to plans</Button>
//                 <Text type="secondary">Step 2 · Create your workspace</Text>
//               </Space>
//               <Card size="small" style={{ marginBottom: 20, background: "#faf7f9", borderColor: "#ead9e2" }}>
//                 {(() => {
//                   const selected = standardPlans.find((plan) => plan.code === selectedPlanCode);
//                   const selectedPrice = selected?.prices?.find((item) => item.currency === currency && item.billingInterval === billingInterval);
//                   const trialDays = billingInterval === "monthly" ? selected?.trialDays ?? 0 : 0;
//                   const firstChargeDate = new Date(Date.now() + trialDays * 86400000);
//                   if (!selectedPrice) return <Text type="secondary">The selected plan price is not configured for this currency and billing period.</Text>;
//                   return <Space direction="vertical" size={2}>
//                     <Text strong>{selected?.name} plan price breakdown</Text>
//                     <Text>Plan price: {money(Number(selectedPrice?.amount ?? 0), currency)} / {billingInterval === "yearly" ? "year" : "month"}</Text>
//                     <Text type="secondary">GST excluded. Applicable GST is calculated from your billing address and added at checkout.</Text>
//                     {trialDays > 0 ? <Text type="secondary">Mandate authorization happens now. If your account is eligible for the trial, the first scheduled charge is on or around {firstChargeDate.toLocaleDateString()}; otherwise billing begins after authorization.</Text> : <Text type="secondary">Billing begins after authorization.</Text>}
//                   </Space>;
//                 })()}
//               </Card>

//               <Title level={4} style={{ marginTop: 22 }}>Organization details</Title>
//               <Row gutter={16}>
//                 <Col xs={24} md={12}>
//                   <Form.Item name="organizationName" label="Organization name" rules={[{ required: true, min: 2, max: 120 }]}>
//                     <Input size="large" prefix={<BankOutlined />} onChange={(event) => { if (!form.isFieldTouched("organizationSlug")) form.setFieldValue("organizationSlug", normalizeSlugInput(event.target.value)); }} />
//                   </Form.Item>
//                 </Col>
//                 <Col xs={24} md={12}>
//                   <Form.Item name="organizationSlug" label="Slug" rules={[{ required: true }, { pattern: SLUG_PATTERN, message: "Use lowercase letters, numbers, and hyphens" }]}>
//                     <Input size="large"  onChange={(event) => form.setFieldValue("organizationSlug", normalizeSlugInput(event.target.value))} />
//                   </Form.Item>
//                 </Col>
//               </Row>

//               <Title level={4} style={{ marginTop: 8 }}>Administrator account</Title>
//               <Title level={5} style={{ marginTop: 8 }}>Billing tax details</Title>
//               <Row gutter={16}>
//                 <Col xs={24} md={8}><Form.Item name="billingCountry" label="Billing country" rules={[{ required: true, message: "Select your billing country" }]}><Select size="large" showSearch optionFilterProp="label" placeholder="Select country" options={COUNTRY_OPTIONS} /></Form.Item></Col>
//                 <Col xs={24} md={8}><Form.Item name="billingState" label="Billing state / region"><Input size="large" maxLength={100} /></Form.Item></Col>
//                 <Col xs={24} md={8}><Form.Item name="gstin" label="GSTIN (optional)"><Input size="large" maxLength={20} /></Form.Item></Col>
//               </Row>
//               <Text type="secondary" style={{ display: "block", marginBottom: 12 }}>Plan prices exclude GST. Applicable GST is calculated from your billing address and added to the recurring charge at checkout.</Text>
//               <Row gutter={16}>
//                 <Col xs={24} md={12}><Form.Item name="adminName" label="Full name" rules={[{ required: true, min: 2, max: 100 }]}><Input size="large" prefix={<UserOutlined />} /></Form.Item></Col>
//                 <Col xs={24} md={12}><Form.Item name="adminEmail" label="Email" rules={[{ required: true, type: "email" }]}><Input size="large" prefix={<MailOutlined />} autoComplete="off" /></Form.Item></Col>
//                 <Col xs={24} md={12}><Form.Item name="adminPhone" label="Mobile number" rules={[{ required: true, pattern: /^[6-9]\d{9}$/, message: "Enter a valid 10-digit Indian mobile number" }]}><Input size="large" prefix={<PhoneOutlined />} maxLength={10} /></Form.Item></Col>
//                 <Col xs={24} md={12}><Form.Item name="password" label="Password" rules={[{ required: true, min: 8, max: 72 }]}><Input.Password size="large" prefix={<LockOutlined />} autoComplete="new-password" /></Form.Item></Col>
//               </Row>
//               <Form.Item name="confirmPassword" label="Confirm password" dependencies={["password"]} rules={[{ required: true }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("password") === value ? Promise.resolve() : Promise.reject(new Error("Passwords do not match")); } })]}>
//                 <Input.Password size="large" prefix={<LockOutlined />} autoComplete="new-password" />
//               </Form.Item>
//               <Alert type="info" showIcon style={{ marginBottom: 18 }} message="Your organization and admin account are created after Razorpay verifies the subscription authorization." />
//               <Button type="primary" size="large" htmlType="submit" block loading={starting} disabled={!plans.length || !activePlans.find((p) => p.code === form.getFieldValue("planCode"))?.prices?.some((p) => p.currency === currency && p.billingInterval === billingInterval)} style={{ height: 48, background: "#701a40" }}>
//                 {selectedPlan ? "Opening secure checkout…" : "Create workspace & continue to checkout"}
//               </Button>
//               </>}
//             </Form>
//           )}
//         </Card>
//         <Modal title="Request an Enterprise quote" open={quoteOpen} onCancel={() => setQuoteOpen(false)} footer={null} destroyOnClose>
//           <Form form={quoteForm} layout="vertical" onFinish={onQuote}>
//             <Form.Item name="organizationName" label="Organization" rules={[{ required: true, min: 2 }]}><Input /></Form.Item>
//             <Form.Item name="contactName" label="Contact name" rules={[{ required: true, min: 2 }]}><Input /></Form.Item>
//             <Form.Item name="contactEmail" label="Work email" rules={[{ required: true, type: "email" }]}><Input /></Form.Item>
//             <Form.Item name="phone" label="Mobile number" rules={[{ required: true, pattern: /^[6-9]\d{9}$/ }]}><Input maxLength={10} /></Form.Item>
//             <Row gutter={12}><Col span={12}><Form.Item name="requestedUsers" label="Users" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col><Col span={12}><Form.Item name="requestedAdmins" label="Super admins" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col></Row>
//             <Row gutter={12}><Col span={12}><Form.Item name="expectedTicketsPerMonth" label="Tickets per month" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col><Col span={12}><Form.Item name="requestedStorageGb" label="Storage (GB)" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item></Col></Row>
//             <Form.Item name="requirements" label="Requirements"><Input.TextArea maxLength={2000} rows={3} /></Form.Item>
//             <Button type="primary" htmlType="submit" loading={submittingQuote} block>Send quote request</Button>
//           </Form>
//         </Modal>
//       </div>
//     </div>
//   );
// }


import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  BankOutlined,
  LockOutlined,
  MailOutlined,
  PhoneOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import {
  useStartPublicSignupMutation,
  useSubmitEnterpriseQuoteMutation,
} from "@redux/api/publicApi";
import {
  normalizeSlug,
  normalizeSlugInput,
  SLUG_PATTERN,
} from "@helpers/orgSlug";
import { COUNTRY_OPTIONS } from "@helpers/countries";
import { AuthFooter, AuthHeader } from "@components/AuthLoginLayout";
import Helpers from "@helpers/common";
import { message } from "@components/NotificationProvider";

const { Text, Title } = Typography;

export default function SignupPage() {
  const [form] = Form.useForm();
  const navigate = useNavigate();
  const [startSignup, { isLoading: starting }] = useStartPublicSignupMutation();
  const [submitQuote, { isLoading: submittingQuote }] =
    useSubmitEnterpriseQuoteMutation();
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteForm] = Form.useForm();
  const [complete, setComplete] = useState(null);

  // Defaults kept so the backend's enum validation passes.
  // The actual plan is still chosen after signing in.
  const billingInterval = "monthly";
  const currency = "INR";

  const onFinish = async (values) => {
    try {
      const response = await startSignup({
        organizationName: values.organizationName.trim(),
        organizationSlug: normalizeSlug(values.organizationSlug),
        adminName: values.adminName.trim(),
        adminEmail: values.adminEmail.trim().toLowerCase(),
        adminPhone: values.adminPhone.trim(),
        password: values.password,
        billingCountry: values.billingCountry.trim().toUpperCase(),
        billingState: values.billingState?.trim(),
        gstin: values.gstin?.trim(),
        billingInterval,
        currency,
      }).unwrap();

      const payload = response?.data;
      const organization = payload?.organization ?? payload;
      if (!organization?.slug) {
        throw new Error("Signup response did not include an organization.");
      }
      setComplete({
        organization,
        adminEmail: payload?.adminEmail ?? values.adminEmail,
      });
    } catch (error) {
      message.error(Helpers.errorHandler(error));
    }
  };

  const onQuote = async (values) => {
    try {
      await submitQuote({ ...values, billingInterval, currency }).unwrap();
      setQuoteOpen(false);
      quoteForm.resetFields();
      message.success(
        "Enterprise quote request sent. SupportMi will contact you.",
      );
    } catch (error) {
      message.error(Helpers.errorHandler(error));
    }
  };

  if (complete?.organization?.slug) {
    return (
      <div
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 20,
          background: "#f8fafc",
        }}
      >
        <Card style={{ width: "100%", maxWidth: 480, borderRadius: 16 }}>
          <AuthHeader
            title="Workspace created"
            subtitle="Your account is ready. Sign in to choose a plan."
          />
          <Alert
            type="success"
            showIcon
            message={complete.organization.name}
            description={`Admin account: ${complete.adminEmail}`}
          />
          <Button
            type="primary"
            block
            size="large"
            style={{ marginTop: 20, background: "#701a40" }}
            onClick={() =>
              navigate(`/auth/org/${complete.organization.slug}`, {
                replace: true,
              })
            }
          >
            Continue to sign in
          </Button>
          <AuthFooter />
        </Card>
      </div>
    );
  }

  return (
    <>
      <div
        style={{
          minHeight: "100dvh",
          padding: "28px 16px",
          background: "#f8fafc",
        }}
      >
        <div style={{ maxWidth: 1020, margin: "0 auto" }}>
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate("/auth/login")}
          >
            Back to sign in
          </Button>
          <Card style={{ marginTop: 12, borderRadius: 16 }}>
            <AuthHeader
              title="Create your SupportMi workspace"
              subtitle="Create your organization and admin account. You can choose a plan after signing in."
            />
            <Form
              form={form}
              layout="vertical"
              autoComplete="off"
              onFinish={onFinish}
              initialValues={{ billingCountry: "IN" }}
            >
              {/* <Title level={4} style={{ marginTop: 0, marginBottom: 16 }}>
                Create your workspace
              </Title> */}

              <Title level={4} style={{ marginTop: 22 }}>
                Organization details
              </Title>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="organizationName"
                    label="Organization name"
                    rules={[{ required: true, min: 2, max: 120 }]}
                  >
                    <Input
                      size="large"
                      prefix={<BankOutlined />}
                      onChange={(event) => {
                        if (!form.isFieldTouched("organizationSlug"))
                          form.setFieldValue(
                            "organizationSlug",
                            normalizeSlugInput(event.target.value),
                          );
                      }}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="organizationSlug"
                    label="Slug"
                    rules={[
                      { required: true },
                      {
                        pattern: SLUG_PATTERN,
                        message:
                          "Use lowercase letters, numbers, and hyphens",
                      },
                    ]}
                  >
                    <Input
                      size="large"
                      onChange={(event) =>
                        form.setFieldValue(
                          "organizationSlug",
                          normalizeSlugInput(event.target.value),
                        )
                      }
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Title level={4} style={{ marginTop: 8 }}>
                Administrator account
              </Title>
              <Title level={5} style={{ marginTop: 8 }}>
                Billing tax details
              </Title>
              <Row gutter={16}>
                <Col xs={24} md={8}>
                  <Form.Item
                    name="billingCountry"
                    label="Billing country"
                    rules={[
                      {
                        required: true,
                        message: "Select your billing country",
                      },
                    ]}
                  >
                    <Select
                      size="large"
                      showSearch
                      optionFilterProp="label"
                      placeholder="Select country"
                      options={COUNTRY_OPTIONS}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item
                    name="billingState"
                    label="Billing state / region"
                  >
                    <Input size="large" maxLength={100} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item name="gstin" label="GSTIN (optional)">
                    <Input size="large" maxLength={20} />
                  </Form.Item>
                </Col>
              </Row>
              <Text
                type="secondary"
                style={{ display: "block", marginBottom: 12 }}
              >
                Plan prices exclude GST. Applicable GST is calculated from your
                billing address when you subscribe after signing in.
              </Text>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="adminName"
                    label="Full name"
                    rules={[{ required: true, min: 2, max: 100 }]}
                  >
                    <Input size="large" prefix={<UserOutlined />} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="adminEmail"
                    label="Email"
                    rules={[{ required: true, type: "email" }]}
                  >
                    <Input
                      size="large"
                      prefix={<MailOutlined />}
                      autoComplete="off"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="adminPhone"
                    label="Mobile number"
                    rules={[
                      {
                        required: true,
                        pattern: /^[6-9]\d{9}$/,
                        message:
                          "Enter a valid 10-digit Indian mobile number",
                      },
                    ]}
                  >
                    <Input
                      size="large"
                      prefix={<PhoneOutlined />}
                      maxLength={10}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="password"
                    label="Password"
                    rules={[{ required: true, min: 8, max: 72 }]}
                  >
                    <Input.Password
                      size="large"
                      prefix={<LockOutlined />}
                      autoComplete="new-password"
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item
                name="confirmPassword"
                label="Confirm password"
                dependencies={["password"]}
                rules={[
                  { required: true },
                  ({ getFieldValue }) => ({
                    validator(_, value) {
                      return !value || getFieldValue("password") === value
                        ? Promise.resolve()
                        : Promise.reject(
                            new Error("Passwords do not match"),
                          );
                    },
                  }),
                ]}
              >
                <Input.Password
                  size="large"
                  prefix={<LockOutlined />}
                  autoComplete="new-password"
                />
              </Form.Item>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 18 }}
                message="Your organization and admin account will be created now. You can choose a subscription plan after signing in."
              />
              <Button
                type="primary"
                size="large"
                htmlType="submit"
                block
                loading={starting}
                style={{ height: 48, background: "#701a40" }}
              >
                {starting ? "Creating workspace…" : "Create workspace"}
              </Button>
            </Form>
          </Card>
          <Modal
            title="Request an Enterprise quote"
            open={quoteOpen}
            onCancel={() => setQuoteOpen(false)}
            footer={null}
            destroyOnClose
          >
            <Form form={quoteForm} layout="vertical" onFinish={onQuote}>
              <Form.Item
                name="organizationName"
                label="Organization"
                rules={[{ required: true, min: 2 }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="contactName"
                label="Contact name"
                rules={[{ required: true, min: 2 }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="contactEmail"
                label="Work email"
                rules={[{ required: true, type: "email" }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="phone"
                label="Mobile number"
                rules={[{ required: true, pattern: /^[6-9]\d{9}$/ }]}
              >
                <Input maxLength={10} />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="requestedUsers"
                    label="Users"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="requestedAdmins"
                    label="Super admins"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="expectedTicketsPerMonth"
                    label="Tickets per month"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="requestedStorageGb"
                    label="Storage (GB)"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="requirements" label="Requirements">
                <Input.TextArea maxLength={2000} rows={3} />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                loading={submittingQuote}
                block
              >
                Send quote request
              </Button>
            </Form>
          </Modal>
        </div>
      </div>
    </>
  );
}
