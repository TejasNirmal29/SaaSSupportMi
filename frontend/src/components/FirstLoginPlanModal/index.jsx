import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Segmented, Tag, Typography } from "antd";
import { ArrowRightOutlined, CheckOutlined, CloseOutlined, CrownOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import { useGetPublicPlansQuery } from "@redux/api/publicApi";
import { PLAN_FEATURE_DEFS } from "@config/planFeatures";

const { Paragraph, Text, Title } = Typography;
const DISMISSED_PREFIX = "supportmi:first-login-plans:";

function priceFor(plan, interval) {
  const price = plan?.prices?.find((item) => item.currency === "INR" && item.billingInterval === interval);
  return price ? Number(price.amount).toLocaleString("en-IN") : "Contact us";
}

function planFeatures(plan) {
  const limit = (value, label) => value == null ? `Unlimited ${label}` : `Up to ${value.toLocaleString("en-IN")} ${label}`;
  const storage = plan.storageMb == null ? "Customized secure storage" : `${plan.storageMb >= 1024 ? plan.storageMb / 1024 : plan.storageMb} ${plan.storageMb >= 1024 ? "GB" : "MB"} secure storage`;
  return [
    limit(plan.maxAgents, "users"),
    limit(plan.maxOrgAdmins, "organization admins"),
    limit(plan.maxTicketsMonth, "tickets/month"),
    limit(plan.maxContacts, "customers"),
    storage,
    ...PLAN_FEATURE_DEFS.filter((feature) => plan[feature.key]).map((feature) => feature.label),
  ];
}

export default function FirstLoginPlanModal() {
  const navigate = useNavigate();
  const { token, user } = useSelector((state) => state.auth);
  const [open, setOpen] = useState(false);
  const [interval, setInterval] = useState("monthly");
  const { data } = useGetPublicPlansQuery(undefined, { skip: !token });
  const plans = useMemo(() => (data?.data ?? []).filter((plan) => ["BASIC", "BUSINESS", "ENTERPRISE"].includes(plan.code)).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)), [data]);

  useEffect(() => {
    if (!token || !user?.id || user.role !== "ORG_ADMIN" || !user.createdAt) return;
    const createdAt = new Date(user.createdAt).getTime();
    const isNewAccount = Number.isFinite(createdAt) && Date.now() - createdAt < 48 * 60 * 60 * 1000;
    if (isNewAccount && !localStorage.getItem(`${DISMISSED_PREFIX}${user.id}`)) setOpen(true);
  }, [token, user?.id, user?.role, user?.createdAt]);

  const close = () => {
    if (user?.id) localStorage.setItem(`${DISMISSED_PREFIX}${user.id}`, "1");
    setOpen(false);
  };

  const goToBilling = (planCode) => {
    close();
    navigate(`/super-admin/billing?plan=${planCode}&interval=${interval}`);
  };

  return (
    <Modal open={open} onCancel={close} footer={null} width={1360} centered destroyOnClose closeIcon={<CloseOutlined />} className="first-login-plan-modal">
      <div style={{ textAlign: "center", padding: "8px 0 18px" }}>
        <Title level={2} style={{ margin: 0, color: "#24243a", fontFamily: "Georgia, serif" }}>Welcome to SupportMi! 🎉</Title>
        <Paragraph style={{ maxWidth: 760, margin: "14px auto 18px", color: "#596178", fontSize: 16 }}>Your account is active with a <b>{plans.find((plan) => plan.code === "BASIC")?.trialDays ?? 30}-day free Basic trial.</b> Choose a plan to continue with the SupportMi tools and limits configured for your organization.</Paragraph>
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
            <div className="first-login-features">{features.map((feature, featureIndex) => <div key={feature}><CheckOutlined /> <span>{feature}</span></div>)}</div>
            <Button block size="large" type={isBusiness ? "primary" : "default"} onClick={() => goToBilling(code)} icon={code === "ENTERPRISE" ? <TeamOutlined /> : <ArrowRightOutlined />} iconPosition="end">{code === "ENTERPRISE" ? "Upgrade to Enterprise" : `Upgrade to ${plan.name}`}</Button>
          </div>;
        })}
      </div>
      <div className="first-login-plan-footer"><SafetyCertificateOutlined /> Your {plans.find((plan) => plan.code === "BASIC")?.trialDays ?? 30}-day Basic trial is active. Upgrading to a paid plan begins immediate subscription billing.<Button type="link" onClick={close}>Continue with Free Basic Trial <ArrowRightOutlined /></Button></div>
    </Modal>
  );
}
