import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Segmented, Tag, Typography, message } from "antd";
import { ArrowRightOutlined, CheckOutlined, CloseOutlined, CrownOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import { useGetPublicPlansQuery } from "@redux/api/publicApi";
import { useGetBillingWelcomeQuery, useDismissBillingWelcomeMutation } from "@redux/api/billingApi";
import { PLAN_FEATURE_DEFS } from "@config/planFeatures";

const { Paragraph, Text, Title } = Typography;

function priceFor(plan, interval) {
  const price = plan?.prices?.find((item) => item.currency === "INR" && item.billingInterval === interval);
  return price ? Number(price.amount).toLocaleString("en-IN") : "Contact us";
}

function planFeatures(plan) {
  const limit = (value, label) => value == null ? `Unlimited ${label}` : `Up to ${value.toLocaleString("en-IN")} ${label}`;
  const storage = plan.storageMb == null ? "Customized secure storage" : `${plan.storageMb >= 1024 ? plan.storageMb / 1024 : plan.storageMb} ${plan.storageMb >= 1024 ? "GB" : "MB"} secure storage`;
  return [
    limit(plan.maxAgents, "users"),
    limit(plan.maxOrgAdmins, "super admins"),
    limit(plan.maxTicketsMonth, "tickets/month"),
    limit(plan.maxContacts, "customers"),
    storage,
    ...PLAN_FEATURE_DEFS.filter((feature) => plan[feature.key]).map((feature) => feature.label),
  ];
}

export default function FirstLoginPlanModal() {
  const navigate = useNavigate();
  const { token, user } = useSelector((state) => state.auth);
  const eligible = Boolean(token && user?.role === "ORG_ADMIN" && user?.isSystemAdmin);
  const { data: welcome } = useGetBillingWelcomeQuery(undefined, { skip: !eligible });
  const [dismissWelcome, { isLoading: dismissing }] = useDismissBillingWelcomeMutation();
  const [dismissedUserId, setDismissedUserId] = useState(null);
  const open = eligible && Boolean(welcome?.data?.show) && dismissedUserId !== user?.id;
  const [interval, setInterval] = useState("monthly");
  const { data } = useGetPublicPlansQuery(undefined, { skip: !open });
  const plans = useMemo(() => (data?.data ?? []).filter((plan) => ["BASIC", "BUSINESS", "ENTERPRISE"].includes(plan.code)).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)), [data]);

  const close = async () => {
    try {
      await dismissWelcome().unwrap();
      setDismissedUserId(user?.id);
      return true;
    } catch {
      message.error("Could not save your preference. Please try again.");
      return false;
    }
  };

  const goToBilling = async (planCode) => {
    if (await close()) navigate(`/super-admin/billing?plan=${planCode}&interval=${interval}`);
  };

  return (
    <Modal open={open} onCancel={close} closable={!dismissing} maskClosable={!dismissing} footer={null} width={1180} style={{ top: 24 }} styles={{ body: { maxHeight: "calc(100vh - 120px)", overflowY: "auto" } }} destroyOnClose closeIcon={<CloseOutlined />} className="first-login-plan-modal">
      <div style={{ textAlign: "center", padding: "8px 0 18px" }}>
        <Title level={2} style={{ margin: 0, color: "#24243a", fontFamily: "Georgia, serif" }}>Welcome to SupportMi! 🎉</Title>
        <Paragraph style={{ maxWidth: 760, margin: "14px auto 18px", color: "#596178", fontSize: 16 }}>Your 30-day Basic trial is active until {new Date(welcome?.data?.trialEndsAt).toLocaleDateString("en-IN")}. Continue the trial or review a paid plan.</Paragraph>
        <Segmented value={interval} onChange={setInterval} options={[{ label: "Monthly Billing", value: "monthly" }, { label: <span>Annual Billing <Tag color="green" bordered={false}>Save 5%</Tag></span>, value: "yearly" }]} />
      </div>
      <div className="first-login-plan-grid">
        {plans.map((plan) => {
          const code = plan.code;
          const isBusiness = code === "BUSINESS";
          const features = planFeatures(plan);
          return <div key={code} className={`first-login-plan-card ${isBusiness ? "featured" : ""}`}>
            {isBusiness && <div className="first-login-popular"><CrownOutlined /> Most Popular</div>}
            <div className="first-login-plan-heading"><Title level={3}>{plan.name}</Title><Tag color={code === "BASIC" ? "green" : code === "BUSINESS" ? "magenta" : "default"}>{code === "BASIC" ? "Starter" : code === "BUSINESS" ? "Recommended" : "High Volume"}</Tag></div>
            <Text type="secondary">{plan.description || "SupportMi workspace plan with configurable limits and features"}</Text>
            <div className="first-login-price">{priceFor(plan, interval)}{priceFor(plan, interval) !== "Contact us" && <small> / {interval === "yearly" ? "year" : "month"}</small>}</div>
            <Text type="secondary" className="first-login-tax">+ applicable taxes</Text>
            <div className="first-login-features">{features.map((feature) => <div key={feature}><CheckOutlined /> <span>{feature}</span></div>)}</div>
            <Button block size="large" type={isBusiness ? "primary" : "default"} onClick={() => goToBilling(code)} icon={code === "ENTERPRISE" ? <TeamOutlined /> : <ArrowRightOutlined />} iconPosition="end">{code === "ENTERPRISE" ? "Upgrade to Enterprise" : `Upgrade to ${plan.name}`}</Button>
          </div>;
        })}
      </div>
      <div className="first-login-plan-footer"><SafetyCertificateOutlined /> Plan availability and billing depend on your organization’s current subscription. <Button type="link" onClick={close}>Continue <ArrowRightOutlined /></Button></div>
    </Modal>
  );
}
