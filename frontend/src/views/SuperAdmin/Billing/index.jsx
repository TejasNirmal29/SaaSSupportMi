import { useMemo, useState } from "react";
import { Alert, Button, Card, Col, Descriptions, Flex, Row, Select, Space, Tabs, Tag, Typography } from "antd";
import { CreditCardOutlined, ReloadOutlined } from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  useCancelBillingMutation,
  useGetBillingPlansQuery,
  useGetBillingQuery,
  useStartBillingCheckoutMutation,
  useVerifyBillingCheckoutMutation,
  useVerifyBillingPaymentMethodMutation,
  useRenewBillingMutation,
  useChangeBillingPlanMutation,
  useVerifyBillingOperationMutation,
  useVerifyPlanChangePaymentMutation,
  useCancelScheduledBillingPlanMutation,
} from "@redux/api/billingApi";

const { Text, Title, Paragraph } = Typography;

function money(value, currency = "INR") {
  return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: currency === "JPY" ? 0 : 2 }).format(value ?? 0);
}

function date(value) {
  return value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;
}

async function loadRazorpayCheckout() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Razorpay checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

export default function BillingPage() {
  const notify = useNotifier();
  const { data: billingResponse, isLoading: loadingBilling, refetch } = useGetBillingQuery();
  const { data: plansResponse, isLoading: loadingPlans } = useGetBillingPlansQuery();
  const [startCheckout, { isLoading: starting }] = useStartBillingCheckoutMutation();
  const [verifyCheckout] = useVerifyBillingCheckoutMutation();
  const [verifyPaymentMethod] = useVerifyBillingPaymentMethodMutation();
  const [cancelBilling, { isLoading: cancelling }] = useCancelBillingMutation();
  const [renewBilling, { isLoading: renewing }] = useRenewBillingMutation();
  const [changePlan, { isLoading: changingPlan }] = useChangeBillingPlanMutation();
  const [verifyOperation] = useVerifyBillingOperationMutation();
  const [verifyPlanPayment] = useVerifyPlanChangePaymentMutation();
  const [cancelScheduled, { isLoading: cancellingScheduled }] = useCancelScheduledBillingPlanMutation();
  const [selectedPlan, setSelectedPlan] = useState("");
  const [billingInterval, setBillingInterval] = useState("monthly");
  const [currency, setCurrency] = useState("INR");
  const billing = billingResponse?.data;
  const plans = useMemo(() => plansResponse?.data ?? [], [plansResponse]);
  const current = billing?.subscription;
  const isActive = current && ["active", "authenticated", "trialing", "pending", "halted"].includes(current.status) && (!current.currentEnd || new Date(current.currentEnd) > new Date());
  const availableCurrencies = [...new Set(plans.flatMap((plan) => (plan.prices ?? []).filter((p) => p.billingInterval === billingInterval).map((p) => p.currency)))];

  const beginCheckout = async (plan) => {
    setSelectedPlan(plan.code);
    try {
      await loadRazorpayCheckout();
      const response = await startCheckout({ planCode: plan.code, currency, billingInterval }).unwrap();
      const checkout = response?.data;
      if (!checkout?.subscriptionId || !checkout?.keyId) throw new Error("Checkout details were incomplete.");
      const modal = new window.Razorpay({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: "SupportMi",
        description: `${checkout.plan.name} ${billingInterval} subscription${checkout.trialDays ? ` • ${checkout.trialDays}-day trial` : ""}`,
        prefill: checkout.prefill,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            await verifyCheckout({
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySubscriptionId: payment.razorpay_subscription_id,
              razorpaySignature: payment.razorpay_signature,
            }).unwrap();
            notify("success", { message: "Subscription activated", description: `Your ${checkout.plan.name} plan is now linked to this workspace.` });
            await refetch();
          } catch (error) {
            notify("error", { message: "Could not confirm subscription", description: Helpers.errorHandler(error) });
          }
        },
        modal: { ondismiss: () => setSelectedPlan("") },
      });
      modal.on("payment.failed", (event) => notify("error", { message: "Payment authorization failed", description: event?.error?.description || "Please retry checkout." }));
      modal.open();
    } catch (error) {
      setSelectedPlan("");
      notify("error", { message: "Could not start checkout", description: Helpers.errorHandler(error) });
    }
  };

  const beginOperationCheckout = async (plan, mode = "renewal", operation = "plan-change") => {
    setSelectedPlan(plan?.code ?? operation);
    try {
      await loadRazorpayCheckout();
      const response = operation === "renewal"
        ? await renewBilling().unwrap()
        : await changePlan({ planCode: plan.code, currency, billingInterval, mode }).unwrap();
      const checkout = response?.data;
      if (checkout?.appliedNow) {
        notify("success", { message: `Upgraded to ${checkout.plan.name}`, description: `Razorpay confirmed the immediate plan change. Estimated prorated amount: ${money(checkout.proratedAmount, checkout.currency)}.` });
        await refetch();
        return;
      }
      if (checkout?.authorized) {
        notify("success", { message: operation === "renewal" ? "Renewal is already authorized" : "Plan change is already scheduled" });
        await refetch();
        return;
      }
      if (!checkout?.keyId) throw new Error("Checkout details were incomplete.");
      const orderCheckout = Boolean(checkout.orderId);
      const options = {
        key: checkout.keyId,
        ...(orderCheckout ? { order_id: checkout.orderId } : { subscription_id: checkout.subscriptionId }),
        name: "SupportMi",
        description: orderCheckout ? `${checkout.plan.name} prorated upgrade` : `${checkout.plan.name} ${billingInterval} subscription`,
        prefill: checkout.prefill,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            if (orderCheckout) await verifyPlanPayment({ operationId: checkout.operationId, razorpayPaymentId: payment.razorpay_payment_id, razorpayOrderId: payment.razorpay_order_id, razorpaySignature: payment.razorpay_signature }).unwrap();
            else await verifyOperation({ operationId: checkout.operationId, razorpayPaymentId: payment.razorpay_payment_id, razorpaySubscriptionId: payment.razorpay_subscription_id, razorpaySignature: payment.razorpay_signature }).unwrap();
            notify("success", { message: operation === "renewal" ? "Renewal authorized" : mode === "now" ? "Plan upgraded" : "Plan change scheduled" });
            await refetch();
          } catch (error) { notify("error", { message: "Could not verify billing action", description: Helpers.errorHandler(error) }); }
        },
        modal: { ondismiss: () => setSelectedPlan("") },
      };
      const modal = new window.Razorpay(options);
      modal.on("payment.failed", (event) => notify("error", { message: "Payment authorization failed", description: event?.error?.description || "Please retry checkout." }));
      modal.open();
    } catch (error) {
      notify("error", { message: "Could not start billing action", description: Helpers.errorHandler(error) });
    } finally { setSelectedPlan(""); }
  };

  const cancel = async () => {
    try {
      await cancelBilling().unwrap();
      notify("success", { message: "Cancellation scheduled", description: "Access will continue through the current billing period." });
      refetch();
    } catch (error) {
      notify("error", { message: "Could not cancel subscription", description: Helpers.errorHandler(error) });
    }
  };

  const updatePaymentMethod = async () => {
    try {
      await loadRazorpayCheckout();
      const checkout = new window.Razorpay({
        key: billing?.keyId,
        subscription_id: current?.razorpaySubscriptionId,
        subscription_card_change: 1,
        name: "SupportMi",
        description: `Update payment method for ${current?.plan?.name ?? "your subscription"}`,
        prefill: current?.customer ?? undefined,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            await verifyPaymentMethod({ razorpayPaymentId: payment.razorpay_payment_id, razorpaySubscriptionId: payment.razorpay_subscription_id, razorpaySignature: payment.razorpay_signature }).unwrap();
            notify("success", { message: "Payment method updated" });
            await refetch();
          } catch (error) { notify("error", { message: "Could not verify payment method", description: Helpers.errorHandler(error) }); }
        },
      });
      checkout.open();
    } catch (error) { notify("error", { message: "Could not open payment method update", description: Helpers.errorHandler(error) }); }
  };

  const cancelPlanChange = async () => {
    try { await cancelScheduled().unwrap(); notify("success", { message: "Scheduled plan change cancelled" }); await refetch(); }
    catch (error) { notify("error", { message: "Could not cancel scheduled change", description: Helpers.errorHandler(error) }); }
  };

  return (
    <AppLayout>
      <PageShell title="Billing & subscription" subtitle="Manage your SupportMi plan and recurring payments" roleTag="Organization">
        <Space direction="vertical" size={20} style={{ width: "100%" }}>
          <Card loading={loadingBilling} title={<Space><CreditCardOutlined /><span>Current subscription</span></Space>} extra={<Button icon={<ReloadOutlined />} onClick={() => refetch()}>Refresh</Button>}>
            {current ? (
              <>
                <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
                  <div><Title level={4} style={{ margin: 0 }}>{current.plan.name}</Title><Text type="secondary">{money(current.price, current.currency)} / {current.billingInterval === "yearly" ? "year" : "month"}</Text></div>
                  <Tag color={current.status === "active" || current.status === "trialing" ? "green" : "gold"}>{current.status.replaceAll("_", " ").toUpperCase()}</Tag>
                </Flex>
                <Descriptions size="small" column={{ xs: 1, sm: 2 }} style={{ marginTop: 16 }}>
                  {current.trialEndsAt && <Descriptions.Item label="Trial ends">{date(current.trialEndsAt)}</Descriptions.Item>}
                  {current.currentEnd && <Descriptions.Item label={current.cancelAtCycleEnd ? "Access until" : "Next renewal"}>{date(current.currentEnd)}</Descriptions.Item>}
                  <Descriptions.Item label="Cancellation">{current.cancelAtCycleEnd ? "Scheduled at period end" : "Not scheduled"}</Descriptions.Item>
                  <Descriptions.Item label="Billing period">{current.billingInterval} · {current.currency}</Descriptions.Item>
                  {current.paymentMethod && <Descriptions.Item label="Payment method">{current.paymentMethod}{current.cardNetwork ? ` · ${current.cardNetwork}` : ""}{current.cardLast4 ? ` ending ${current.cardLast4}` : ""}</Descriptions.Item>}
                </Descriptions>
                {current.cancelAtCycleEnd && <Alert type="info" showIcon message="Your plan remains available until the current period ends." />}
                {isActive && <Button style={{ marginTop: 16, marginRight: 8 }} onClick={updatePaymentMethod}>Update payment method</Button>}
                {isActive && !current.cancelAtCycleEnd && <Button danger style={{ marginTop: 16 }} loading={cancelling} onClick={cancel}>Cancel at period end</Button>}
                {(current.cancelAtCycleEnd || !isActive) && <Button type="primary" style={{ marginTop: 16, marginLeft: 8, background: "#701a40" }} loading={renewing} onClick={() => beginOperationCheckout(null, "renewal", "renewal")}>Renew subscription</Button>}
              </>
            ) : (
              <Alert type="info" showIcon message={`No online subscription is linked. Current assigned plan: ${billing?.assignedPlan?.name ?? "—"}.`} description="Choose a plan below to start Razorpay recurring billing. Existing manually provisioned workspaces remain available until a subscription is activated." />
            )}
          </Card>

          <div>
            <Title level={4}>Choose a plan</Title>
            <Paragraph type="secondary">Choose a configured currency and billing interval. Basic includes one 30-day trial per organization.</Paragraph>
            <Space wrap style={{ marginBottom: 16 }}>
              <Tabs activeKey={billingInterval} onChange={setBillingInterval} items={[{ key: "monthly", label: "Monthly" }, { key: "yearly", label: "Yearly" }]} />
              <Select aria-label="Billing currency" value={currency} onChange={setCurrency} options={availableCurrencies.map((value) => ({ value, label: value }))} style={{ width: 100 }} />
            </Space>
            <Row gutter={[16, 16]}>
              {loadingPlans ? <Col span={24}><Card loading /></Col> : plans.map((plan) => (
                <Col xs={24} md={8} key={plan.id}>
                  <Card style={{ height: "100%", borderRadius: 14, borderColor: billing?.assignedPlan?.id === plan.id ? "#701a40" : undefined }}>
                    <Space direction="vertical" size={10} style={{ width: "100%" }}>
                      <Flex justify="space-between" align="center"><Title level={4} style={{ margin: 0 }}>{plan.name}</Title>{billing?.assignedPlan?.id === plan.id && <Tag color="purple">Assigned</Tag>}</Flex>
                      {(() => { const price = plan.prices?.find((item) => item.currency === currency && item.billingInterval === billingInterval); return <Title level={2} style={{ margin: 0 }}>{price ? money(Number(price.amount), currency) : "Price unavailable"}<Text type="secondary" style={{ fontSize: 14, fontWeight: 400 }}> / {billingInterval === "yearly" ? "year" : "month"}</Text></Title>; })()}
                      {plan.trialDays > 0 && <Text type="success">{plan.trialDays}-day free trial</Text>}
                      <Paragraph type="secondary" style={{ minHeight: 44 }}>{plan.description}</Paragraph>
                      <Text>{plan.maxAgents == null ? "Unlimited users" : `Up to ${plan.maxAgents} users`} · {plan.maxTicketsMonth == null ? "Unlimited tickets" : `${plan.maxTicketsMonth} tickets/month`}</Text>
                      {(!isActive || !current) ? <Button type="primary" block loading={starting && selectedPlan === plan.code} disabled={starting || !plan.prices?.some((item) => item.currency === currency && item.billingInterval === billingInterval)} onClick={() => beginCheckout(plan)} style={{ background: "#701a40" }}>{billing?.assignedPlan?.id === plan.id ? "Subscribe to assigned plan" : `Choose ${plan.name}`}</Button> : plan.sortOrder > (billing?.assignedPlan?.sortOrder ?? 0) ? <Space direction="vertical" style={{ width: "100%" }}><Button type="primary" block loading={changingPlan && selectedPlan === plan.code} disabled={changingPlan || !plan.prices?.some((item) => item.currency === currency && item.billingInterval === billingInterval)} onClick={() => beginOperationCheckout(plan, "now")} style={{ background: "#701a40" }}>Upgrade now (prorated)</Button><Button block loading={changingPlan && selectedPlan === plan.code} disabled={changingPlan || !plan.prices?.some((item) => item.currency === currency && item.billingInterval === billingInterval)} onClick={() => beginOperationCheckout(plan, "renewal")}>Change at renewal</Button></Space> : null}
                    </Space>
                  </Card>
                </Col>
              ))}
            </Row>
            {billing?.operations?.filter((operation) => operation.operation === "scheduled_plan_change").map((operation) => <Alert key={operation.id} style={{ marginTop: 12 }} type="info" showIcon message={`Plan change to ${operation.planName} scheduled for ${date(operation.startAt) ?? "renewal"}.`} action={<Button size="small" loading={cancellingScheduled} onClick={cancelPlanChange}>Cancel change</Button>} />)}
          </div>
          <div>
            <Title level={4}>Invoices & payment history</Title>
            {billing?.invoices?.length ? <Space direction="vertical" style={{ width: "100%" }}>{billing.invoices.map((invoice) => <Card key={invoice.id} size="small"><Flex justify="space-between" wrap="wrap" gap={12}><div><Text strong>{invoice.description || invoice.invoiceNumber || "Subscription invoice"}</Text><br /><Text type="secondary">{date(invoice.paidAt || invoice.issuedAt)} · {invoice.status}</Text><br /><Text type="secondary">Base {money(invoice.taxableAmount, invoice.currency)}{invoice.taxRateBps ? ` · GST ${invoice.taxRateBps / 100}% ${money(invoice.taxAmount, invoice.currency)}${invoice.taxCollected ? " collected" : " not confirmed in Razorpay total"}` : " · No GST amount recorded"}</Text></div><Space>{money(invoice.amount, invoice.currency)}{invoice.shortUrl && <Button href={invoice.shortUrl} target="_blank">View invoice</Button>}</Space></Flex></Card>)}</Space> : <Text type="secondary">Invoices will appear here after Razorpay generates them.</Text>}
          </div>
        </Space>
      </PageShell>
    </AppLayout>
  );
}
