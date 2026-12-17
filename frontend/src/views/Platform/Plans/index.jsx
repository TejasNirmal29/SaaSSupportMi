import { useMemo, useState, useCallback, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useSearchAction } from "@hooks/useSearchAction";
import dayjs from "dayjs";
import {
  Button,
  Card,
  Col,
  Descriptions,
  DatePicker,
  Divider,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  CheckCircleFilled,
  CloseCircleFilled,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import DataTable from "@components/DataTable";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import TableSkeleton from "@components/ui/TableSkeleton";
import Constants from "@constants";
import {
  useListPlansQuery,
  useCreatePlanMutation,
  useUpdatePlanMutation,
  useListEnterpriseQuotesQuery,
  useUpdateEnterpriseQuoteMutation,
  useListOrganizationsQuery,
  useListEnterpriseOffersQuery,
  useCreateEnterpriseOfferMutation,
  useUpdateEnterpriseOfferMutation,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  PLAN_FEATURE_DEFS,
  SUPPORT_TIER_OPTIONS,
  formatSupportTier,
  formatStorageFromMb,
  formatLimit,
  mbToGbInput,
  gbInputToMb,
} from "@config/planFeatures";

const { Text, Paragraph, Title } = Typography;
const PRIMARY = "#701a40";
const PRICE_CURRENCIES = ["INR", "USD", "EUR", "GBP", "JPY"];
const PRICE_INTERVALS = ["monthly", "yearly"];
const INR_YEARLY_BASE_PRICES = { BASIC: 9999, BUSINESS: 24999, ENTERPRISE: 49999 };

function priceField(currency, interval) { return ["planPrices", currency, interval]; }
function razorpayPlanField(currency, interval) { return ["razorpayPlanIds", currency, interval]; }
function defaultInrYearlyPrice(code, monthlyPrice) {
  return INR_YEARLY_BASE_PRICES[String(code ?? "").toUpperCase()] ?? Number(monthlyPrice ?? 0) * 12;
}

const emptyForm = {
  code: "",
  name: "",
  description: "",
  monthlyPriceInr: 0,
  razorpayPlanIds: {},
  trialDays: 0,
  supportTier: "48h",
  sortOrder: 0,
  maxAgents: undefined,
  maxOrgAdmins: undefined,
  maxTicketsMonth: undefined,
  maxContacts: undefined,
  storageGb: undefined,
  featureTicketing: true,
  featureAssignAgents: true,
  featureEmailNotifications: true,
  featureAuditLogs: true,
  featureRbac: true,
  featureReports: false,
  featureSla: false,
  featureMfa: true,
  featureMultiBranch: true,
  featureLiveChat: false,
  isActive: true,
  isPublic: true,
};

function LimitCell({ value, unlimitedLabel = "Unlimited" }) {
  if (value == null) {
    return <Tag color="purple">{unlimitedLabel}</Tag>;
  }
  return <Text>{value.toLocaleString()}</Text>;
}

function FeatureStatus({ enabled, label }) {
  return (
    <Flex align="center" gap={8} style={{ minHeight: 28 }}>
      {enabled ? (
        <CheckCircleFilled style={{ color: "#059669", fontSize: 15 }} />
      ) : (
        <CloseCircleFilled style={{ color: "#cbd5e1", fontSize: 15 }} />
      )}
      <Text
        style={{
          fontSize: 13,
          color: enabled ? "rgba(0,0,0,0.88)" : "#94a3b8",
        }}
      >
        {label}
      </Text>
    </Flex>
  );
}

const FEATURE_GROUPS = PLAN_FEATURE_DEFS.reduce((acc, def) => {
  if (!acc[def.group]) acc[def.group] = [];
  acc[def.group].push(def);
  return acc;
}, {});

function PlanViewDrawer({ plan, open, onClose, onEdit }) {
  return (
    <Drawer
      title={null}
      open={open}
      onClose={onClose}
      width={520}
      destroyOnClose
      styles={{ body: { paddingTop: 16 } }}
      extra={
        plan ? (
          <Button
            type="primary"
            icon={<EditOutlined />}
            onClick={() => {
              onClose();
              onEdit(plan);
            }}
            style={{ background: PRIMARY }}
          >
            Edit plan
          </Button>
        ) : null
      }
    >
      {plan && (
        <>
          <Space
            direction="vertical"
            size={4}
            style={{ width: "100%", marginBottom: 8 }}
          >
            <Flex align="center" gap={10} wrap="wrap">
              <Title level={3} style={{ margin: 0 }}>
                {plan.name}
              </Title>
              <Tag color="blue">{plan.code}</Tag>
              {plan.isActive === false ? (
                <Tag color="red">Inactive</Tag>
              ) : (
                <Tag color="green">Active</Tag>
              )}
            </Flex>
            <Text type="secondary">{formatSupportTier(plan.supportTier)}</Text>
          </Space>

          <Paragraph
            type="secondary"
            style={{ marginBottom: 20, whiteSpace: "pre-wrap" }}
          >
            {plan.description || "No description"}
          </Paragraph>

          <Divider orientation="left" style={{ marginTop: 8 }}>
            Billing
          </Divider>
          <Descriptions size="small" column={1} bordered labelStyle={{ width: 160, background: "#fafafa" }}>
            <Descriptions.Item label="Price / month">₹{Number(plan.monthlyPriceInr ?? 0).toLocaleString("en-IN")}</Descriptions.Item>
            <Descriptions.Item label="Free trial">{plan.trialDays ? `${plan.trialDays} days` : "None"}</Descriptions.Item>
            <Descriptions.Item label="Visibility">{plan.isPublic ? "Public catalog" : "Private / offer only"}</Descriptions.Item>
            <Descriptions.Item label="Razorpay mappings">
              <Space direction="vertical" size={2}>
                {plan.razorpayPlanId && <Text>Legacy INR / monthly: {plan.razorpayPlanId}</Text>}
                {(plan.prices ?? []).map((price) => <Text key={price.id}>Base {price.currency} / {price.billingInterval}: {Number(price.amount).toLocaleString()} · {price.razorpayPlanId || "not linked yet"}</Text>)}
                {(plan.taxPlanMappings ?? []).map((mapping) => <Text key={mapping.id}>Taxed {mapping.currency} / {mapping.billingInterval} ({mapping.taxJurisdiction} GST {mapping.taxRateBps / 100}%): {Number(mapping.grossAmount).toLocaleString()} · {mapping.razorpayPlanId}</Text>)}
                {!plan.prices?.length && !plan.taxPlanMappings?.length && !plan.razorpayPlanId && <Text type="secondary">No configured price mappings</Text>}
              </Space>
            </Descriptions.Item>
          </Descriptions>

          <Divider orientation="left" style={{ marginTop: 8 }}>
            Limits
          </Divider>
          <Descriptions
            size="small"
            column={1}
            bordered
            labelStyle={{ width: 160, background: "#fafafa" }}
          >
            <Descriptions.Item label="Users">
              {formatLimit(plan.maxAgents)}
            </Descriptions.Item>
            <Descriptions.Item label="Org admins">
              {formatLimit(plan.maxOrgAdmins, { unlimitedLabel: "Customized" })}
            </Descriptions.Item>
            <Descriptions.Item label="Tickets / month">
              {formatLimit(plan.maxTicketsMonth)}
            </Descriptions.Item>
            <Descriptions.Item label="Customers">
              {formatLimit(plan.maxContacts, { unlimitedLabel: "1000+" })}
            </Descriptions.Item>
            <Descriptions.Item label="Storage">
              {formatStorageFromMb(plan.storageMb)}
              {plan.storageMb != null && (
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                  ({plan.storageMb.toLocaleString()} MB)
                </Text>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Display order">
              {plan.sortOrder ?? 0}
            </Descriptions.Item>
          </Descriptions>

          <Divider orientation="left">Features</Divider>
          <Row gutter={[16, 16]}>
            {Object.entries(FEATURE_GROUPS).map(([group, defs]) => (
              <Col xs={24} sm={12} key={group}>
                <Card
                  size="small"
                  title={
                    <Text strong style={{ fontSize: 13 }}>
                      {group}
                    </Text>
                  }
                  styles={{ body: { padding: "10px 14px" } }}
                >
                  <Space direction="vertical" size={4} style={{ width: "100%" }}>
                    {defs.map((def) => (
                      <FeatureStatus
                        key={def.key}
                        enabled={!!plan[def.key]}
                        label={def.label}
                      />
                    ))}
                  </Space>
                </Card>
              </Col>
            ))}
          </Row>
        </>
      )}
    </Drawer>
  );
}

export default function PlatformPlans() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#enterprise-quotes") document.getElementById("enterprise-quotes")?.scrollIntoView({ block: "start" });
  }, [hash]);
  const notify = useNotifier();
  const { data, isLoading, isFetching, isError, error, refetch } =
    useListPlansQuery();
  const [createPlan, { isLoading: creating }] = useCreatePlanMutation();
  const [updatePlan, { isLoading: saving }] = useUpdatePlanMutation();
  const { data: quoteResponse } = useListEnterpriseQuotesQuery();
  const [updateQuote] = useUpdateEnterpriseQuoteMutation();
  const { data: organizationsResponse } = useListOrganizationsQuery();
  const { data: enterpriseOfferResponse } = useListEnterpriseOffersQuery();
  const [createEnterpriseOffer, { isLoading: creatingOffer }] = useCreateEnterpriseOfferMutation();
  const [updateEnterpriseOffer, { isLoading: updatingOffer }] = useUpdateEnterpriseOfferMutation();
  const [mode, setMode] = useState(null);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [form] = Form.useForm();
  const [offerForm] = Form.useForm();
  const [offerOpen, setOfferOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState(null);
  const reusedPlanId = Form.useWatch("reusePlanId", offerForm);
  const isReusingPlan = Boolean(reusedPlanId);

  const plans = useMemo(() => data?.data ?? [], [data]);
  const quotes = quoteResponse?.data ?? [];
  const organizations = organizationsResponse?.data ?? [];
  const enterpriseOffers = enterpriseOfferResponse?.data ?? [];
  const reusableEnterprisePlans = plans.filter((plan) =>
    plan.code?.startsWith("ENT_") && plan.isActive && !plan.isPublic && (plan.prices ?? []).length > 0,
  );

  const selectReusablePlan = (planId) => {
    if (!planId) {
      offerForm.setFieldsValue({
        name: "", description: "", amount: undefined, currency: "INR", billingInterval: "monthly", supportTier: undefined,
        maxAgents: undefined, maxOrgAdmins: undefined, maxTicketsMonth: undefined, maxContacts: undefined, storageGb: undefined,
        featureTicketing: undefined, featureAssignAgents: undefined, featureEmailNotifications: undefined, featureAuditLogs: undefined,
        featureRbac: undefined, featureReports: undefined, featureSla: undefined, featureMfa: undefined,
        featureMultiBranch: undefined, featureLiveChat: undefined,
      });
      return;
    }
    const plan = reusableEnterprisePlans.find((candidate) => candidate.id === planId);
    const price = plan?.prices?.[0];
    if (!plan || !price) return;
    offerForm.setFieldsValue({
      name: plan.name,
      description: plan.description ?? "",
      amount: Number(price.amount),
      currency: price.currency,
      billingInterval: price.billingInterval,
      supportTier: plan.supportTier ?? undefined,
      maxAgents: plan.maxAgents,
      maxOrgAdmins: plan.maxOrgAdmins,
      maxTicketsMonth: plan.maxTicketsMonth,
      maxContacts: plan.maxContacts,
      storageGb: mbToGbInput(plan.storageMb),
      featureTicketing: plan.featureTicketing,
      featureAssignAgents: plan.featureAssignAgents,
      featureEmailNotifications: plan.featureEmailNotifications,
      featureAuditLogs: plan.featureAuditLogs,
      featureRbac: plan.featureRbac,
      featureReports: plan.featureReports,
      featureSla: plan.featureSla,
      featureMfa: plan.featureMfa,
      featureMultiBranch: plan.featureMultiBranch,
      featureLiveChat: plan.featureLiveChat,
    });
  };

  const openCreateOffer = () => {
    setEditingOffer(null);
    offerForm.resetFields();
    offerForm.setFieldsValue({ idempotencyKey: crypto.randomUUID(), currency: "INR", billingInterval: "monthly" });
    setOfferOpen(true);
  };

  const openEditOffer = (offer) => {
    if (offer.status !== "offered") return;
    setEditingOffer(offer);
    offerForm.resetFields();
    offerForm.setFieldsValue({
      organizationId: offer.organizationId,
      name: offer.plan?.name,
      description: offer.plan?.description ?? "",
      amount: Number(offer.baseAmount),
      currency: offer.currency,
      billingInterval: offer.billingInterval,
      maxAgents: offer.plan?.maxAgents,
      maxOrgAdmins: offer.plan?.maxOrgAdmins,
      maxTicketsMonth: offer.plan?.maxTicketsMonth,
      maxContacts: offer.plan?.maxContacts,
      storageGb: mbToGbInput(offer.plan?.storageMb),
      supportTier: offer.plan?.supportTier,
      featureTicketing: offer.plan?.featureTicketing,
      featureAssignAgents: offer.plan?.featureAssignAgents,
      featureEmailNotifications: offer.plan?.featureEmailNotifications,
      featureAuditLogs: offer.plan?.featureAuditLogs,
      featureRbac: offer.plan?.featureRbac,
      featureReports: offer.plan?.featureReports,
      featureSla: offer.plan?.featureSla,
      featureMfa: offer.plan?.featureMfa,
      featureMultiBranch: offer.plan?.featureMultiBranch,
      featureLiveChat: offer.plan?.featureLiveChat,
      expiresAt: dayjs(offer.expiresAt),
      terms: offer.terms ?? "",
    });
    setOfferOpen(true);
  };

  const openCreate = () => {
    setMode("create");
    setEditing(null);
    form.setFieldsValue({ ...emptyForm });
  };
  useSearchAction("create", true, openCreate);

  const openEdit = useCallback(
    (plan) => {
      setMode("edit");
      setEditing(plan);
      form.setFieldsValue({
        name: plan.name,
        monthlyPriceInr: plan.monthlyPriceInr ?? 0,
        trialDays: plan.trialDays ?? 0,
        planPrices: Object.fromEntries(PRICE_CURRENCIES.map((currency) => [currency, Object.fromEntries(PRICE_INTERVALS.map((interval) => {
          const price = plan.prices?.find((item) => item.currency === currency && item.billingInterval === interval);
          const fallback = currency === "INR" && interval === "monthly" ? plan.monthlyPriceInr : currency === "INR" && interval === "yearly" ? defaultInrYearlyPrice(plan.code, plan.monthlyPriceInr) : undefined;
          return [interval, price ? Number(price.amount) : fallback];
        }))])),
        razorpayPlanIds: Object.fromEntries(PRICE_CURRENCIES.map((currency) => [currency, Object.fromEntries(PRICE_INTERVALS.map((interval) => [interval, plan.prices?.find((item) => item.currency === currency && item.billingInterval === interval)?.razorpayPlanId ?? (currency === "INR" && interval === "monthly" ? plan.razorpayPlanId : "")]))])),
        description: plan.description ?? "",
        supportTier: plan.supportTier ?? undefined,
        sortOrder: plan.sortOrder ?? 0,
        maxAgents: plan.maxAgents,
        maxOrgAdmins: plan.maxOrgAdmins,
        maxTicketsMonth: plan.maxTicketsMonth,
        maxContacts: plan.maxContacts,
        storageGb: mbToGbInput(plan.storageMb),
        featureTicketing: plan.featureTicketing !== false,
        featureAssignAgents: plan.featureAssignAgents !== false,
        featureEmailNotifications: plan.featureEmailNotifications !== false,
        featureAuditLogs: plan.featureAuditLogs !== false,
        featureRbac: plan.featureRbac !== false,
        featureReports: !!plan.featureReports,
        featureSla: !!plan.featureSla,
        featureMfa: plan.featureMfa !== false,
        featureMultiBranch: plan.featureMultiBranch !== false,
        featureLiveChat: !!plan.featureLiveChat,
        isActive: plan.isActive !== false,
        isPublic: plan.isPublic !== false,
      });
    },
    [form],
  );

  const closeModal = () => {
    setMode(null);
    setEditing(null);
    form.resetFields();
  };

  const onSave = async () => {
    try {
      const values = await form.validateFields();
      const { storageGb, planPrices, razorpayPlanIds, ...rest } = values;
      const inrMonthly = Number(planPrices?.INR?.monthly ?? values.monthlyPriceInr ?? 0);
      const inrYearly = Number(planPrices?.INR?.yearly ?? defaultInrYearlyPrice(rest.code, inrMonthly));
      const payload = {
        ...rest,
        monthlyPriceInr: inrMonthly,
        priceMappings: PRICE_CURRENCIES.flatMap((currency) => PRICE_INTERVALS.map((billingInterval) => ({
          currency,
          billingInterval,
          amount: currency === "INR" && billingInterval === "monthly" ? inrMonthly : currency === "INR" && billingInterval === "yearly" ? inrYearly : planPrices?.[currency]?.[billingInterval] != null ? Number(planPrices[currency][billingInterval]) : null,
          razorpayPlanId: razorpayPlanIds?.[currency]?.[billingInterval]?.trim() || null,
        }))),
        description: values.description?.trim() || null,
        supportTier: values.supportTier || null,
        storageMb: gbInputToMb(storageGb),
      };
      if (mode === "create") {
        await createPlan({
          ...payload,
          code: String(values.code).trim().toUpperCase(),
        }).unwrap();
        notify("success", { message: "Plan created" });
      } else {
        await updatePlan({ code: editing.code, ...payload }).unwrap();
        notify("success", { message: "Plan updated" });
      }
      closeModal();
    } catch (err) {
      if (err?.errorFields) return;
      notify("error", {
        message: mode === "create" ? "Create failed" : "Update failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const onCreateOffer = async () => {
    try {
      const values = await offerForm.validateFields();
      const { storageGb, expiresAt, idempotencyKey, ...rest } = values;
      const payload = {
        ...rest,
        amount: Number(values.amount),
        storageMb: gbInputToMb(storageGb),
        expiresAt: expiresAt.toISOString(),
      };
      if (editingOffer) {
        await updateEnterpriseOffer({ id: editingOffer.id, ...payload }).unwrap();
        notify("success", { message: "Enterprise offer updated" });
      } else {
        await createEnterpriseOffer({ ...payload, idempotencyKey }).unwrap();
        notify("success", { message: values.reusePlanId ? "Enterprise offer created using the existing plan" : "Private Enterprise offer created" });
      }
      setOfferOpen(false);
      setEditingOffer(null);
      offerForm.resetFields();
    } catch (err) {
      if (err?.errorFields) return;
      notify("error", { message: editingOffer ? "Offer update failed" : "Offer creation failed", description: Helpers.errorHandler(err) });
    }
  };

  const columns = useMemo(
    () => [
      {
        title: "Plan",
        key: "plan",
        width: 220,
        fixed: "left",
        render: (_, row) => (
          <Flex vertical gap={2}>
            <Text strong>{row.name}</Text>
            <Space size={6}>
              <Tag color="blue" style={{ margin: 0 }}>
                {row.code}
              </Tag>
              {row.isActive === false ? (
                <Tag color="red" style={{ margin: 0 }}>
                  Inactive
                </Tag>
              ) : (
                <Tag color="green" style={{ margin: 0 }}>
                  Active
                </Tag>
              )}
              <Tag color={row.isPublic ? "blue" : "default"} style={{ margin: 0 }}>{row.isPublic ? "Public" : "Private"}</Tag>
            </Space>
          </Flex>
        ),
      },
      {
        title: "Price / billing period",
        key: "price",
        width: 180,
        align: "right",
        render: (_, row) => {
          const monthlyInr = Number(row.monthlyPriceInr ?? 0);
          const configuredPrices = monthlyInr > 0
            ? [{ currency: "INR", billingInterval: "monthly", amount: monthlyInr }]
            : row.prices ?? [];
          if (!configuredPrices.length) return <Text type="secondary">—</Text>;
          return (
            <Space direction="vertical" size={0} align="end">
              {configuredPrices.map((price) => (
                <Text key={`${price.currency}-${price.billingInterval}`}>
                  {new Intl.NumberFormat("en-IN", {
                    style: "currency",
                    currency: price.currency,
                    maximumFractionDigits: price.currency === "JPY" ? 0 : 2,
                  }).format(Number(price.amount))} / {price.billingInterval === "yearly" ? "year" : "month"}
                </Text>
              ))}
            </Space>
          );
        },
      },
      {
        title: "Razorpay",
        key: "razorpay",
        width: 190,
        render: (_, row) => {
          const configured = row.prices ?? [];
          const linked = configured.filter((price) => price.razorpayPlanId);
          const taxMappings = row.taxPlanMappings ?? [];
          const label = configured.length === 0
            ? row.razorpayPlanId ? "Legacy link only" : "No prices"
            : linked.length === configured.length
              ? "All base prices linked"
              : linked.length > 0
                ? `${linked.length} / ${configured.length} base linked`
                : taxMappings.length > 0 ? "Tax plans linked" : "Not linked";
          const color = configured.length > 0 && linked.length === configured.length
            ? "green"
            : linked.length > 0 || taxMappings.length > 0 || row.razorpayPlanId ? "gold" : "default";
          return (
            <Tooltip title={<Space direction="vertical" size={2}>
              {configured.map((price) => <Text key={price.id} style={{ color: "white" }}>{price.currency} / {price.billingInterval}: {price.razorpayPlanId || "Not linked"}</Text>)}
              {taxMappings.map((mapping) => <Text key={mapping.id} style={{ color: "white" }}>Taxed {mapping.currency} / {mapping.billingInterval} ({mapping.taxJurisdiction}): {mapping.razorpayPlanId}</Text>)}
              {row.razorpayPlanId && <Text style={{ color: "white" }}>Legacy INR / monthly: {row.razorpayPlanId}</Text>}
              {!configured.length && !taxMappings.length && !row.razorpayPlanId && <Text style={{ color: "white" }}>No Razorpay plan IDs assigned.</Text>}
            </Space>}>
              <Tag color={color}>{label}</Tag>
            </Tooltip>
          );
        },
      },
      {
        title: "Support",
        key: "support",
        width: 160,
        render: (_, row) => (
          <Text style={{ fontSize: 13 }}>
            {formatSupportTier(row.supportTier)}
          </Text>
        ),
      },
      {
        title: "Users",
        key: "agents",
        width: 100,
        align: "right",
        render: (_, row) => <LimitCell value={row.maxAgents} />,
      },
      {
        title: "Admins",
        key: "admins",
        width: 100,
        align: "right",
        render: (_, row) => (
          <LimitCell value={row.maxOrgAdmins} unlimitedLabel="Custom" />
        ),
      },
      {
        title: "Tickets/mo",
        key: "tickets",
        width: 110,
        align: "right",
        render: (_, row) => <LimitCell value={row.maxTicketsMonth} />,
      },
      {
        title: "Customers",
        key: "contacts",
        width: 100,
        align: "right",
        render: (_, row) => (
          <LimitCell value={row.maxContacts} unlimitedLabel="1000+" />
        ),
      },
      {
        title: "Storage",
        key: "storage",
        width: 130,
        render: (_, row) => (
          <Text style={{ fontSize: 13 }}>
            {row.storageMb == null
              ? "Customized"
              : `${mbToGbInput(row.storageMb)} GB`}
          </Text>
        ),
      },
      {
        title: "Features",
        key: "features",
        width: 160,
        render: (_, row) => {
          const enabled = PLAN_FEATURE_DEFS.filter((d) => row[d.key]).length;
          return (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {enabled} / {PLAN_FEATURE_DEFS.length} enabled
            </Text>
          );
        },
      },
      {
        title: "Actions",
        key: "actions",
        fixed: "right",
        width: 110,
        render: (_, row) => (
          <Space size={2} onClick={(e) => e.stopPropagation()}>
            <Tooltip title="View details">
              <Button
                type="text"
                icon={<EyeOutlined />}
                onClick={() => setViewing(row)}
              />
            </Tooltip>
            <Tooltip title="Edit">
              <Button
                type="text"
                icon={<EditOutlined />}
                onClick={() => openEdit(row)}
              />
            </Tooltip>
          </Space>
        ),
      },
    ],
    [openEdit],
  );

  return (
    <AppLayout>
      <PageShell
        title="Plans"
        subtitle="Subscription catalog — limits, support, and included features"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_HOME}
        extra={<Space wrap>
          <Button onClick={openCreateOffer}>Create Enterprise offer</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} style={{ background: PRIMARY }}>Create Plan</Button>
        </Space>}
      >
        <Card styles={{ body: { padding: 0 } }}>
          <QueryStateBoundary
            isLoading={isLoading}
            isError={isError}
            error={error}
            onRetry={refetch}
            errorTitle="Failed to load plans"
            loadingFallback={<TableSkeleton />}
          >
            <DataTable
              rowKey="id"
              columns={columns}
              dataSource={plans}
              loading={isFetching && !isLoading}
              pagination={{ pageSize: 10, showSizeChanger: true }}
              scroll={{ x: 1200 }}
              onRow={(row) => ({
                onClick: () => setViewing(row),
                style: { cursor: "pointer" },
              })}
            />
          </QueryStateBoundary>
        </Card>

        <Card id="enterprise-quotes" title="Enterprise quote requests" style={{ marginTop: 18 }}>
          {quotes.length ? <Space direction="vertical" style={{ width: "100%" }} size={10}>
            {quotes.map((quote) => (
              <Card key={quote.id} size="small">
                <Flex justify="space-between" align="flex-start" gap={12} wrap="wrap">
                  <Flex vertical gap={4}>
                    <Text strong>{quote.organizationName} · {quote.contactName}</Text>
                    <Text type="secondary">{quote.contactEmail} · {quote.phone}</Text>
                    <Text>{quote.requestedUsers} users · {quote.requestedAdmins} admins · {quote.expectedTicketsPerMonth} tickets/mo · {quote.requestedStorageGb} GB · {quote.currency} / {quote.billingInterval}</Text>
                    {quote.requirements && <Text type="secondary">{quote.requirements}</Text>}
                  </Flex>
                  <Select value={quote.status} style={{ width: 130 }} onChange={(status) => updateQuote({ id: quote.id, status })} options={["new", "contacted", "quoted", "closed"].map((status) => ({ value: status, label: status }))} />
                </Flex>
              </Card>
            ))}
          </Space> : <Text type="secondary">No Enterprise quote requests yet.</Text>}
        </Card>

        <Card title="Organization specific Enterprise offers" style={{ marginTop: 18 }}>
          {enterpriseOffers.length ? <Space direction="vertical" style={{ width: "100%" }} size={10}>
            {enterpriseOffers.map((offer) => {
              const providerIds = [
                ...(offer.plan?.prices ?? []).filter((price) => price.currency === offer.currency && price.billingInterval === offer.billingInterval).map((price) => price.razorpayPlanId ? `base ${price.razorpayPlanId}` : null).filter(Boolean),
                ...(offer.plan?.taxPlanMappings ?? []).filter((mapping) => mapping.currency === offer.currency && mapping.billingInterval === offer.billingInterval).map((mapping) => `tax inclusive ${mapping.razorpayPlanId}`),
              ];
              return <Card key={offer.id} size="small">
                <Flex justify="space-between" align="flex-start" gap={12} wrap="wrap">
                  <Flex vertical gap={4}>
                    <Text strong>{offer.organization?.name} · {offer.plan?.name}</Text>
                    <Text type="secondary">Offer {offer.id} · {offer.status} · expires {new Date(offer.expiresAt).toLocaleDateString()}</Text>
                    <Text>{offer.currency} {Number(offer.baseAmount).toLocaleString()} base + {Number(offer.taxAmount).toLocaleString()} tax = {Number(offer.grossAmount).toLocaleString()} / {offer.billingInterval}</Text>
                    <Text type="secondary">Razorpay plan: {providerIds.length ? providerIds.join(", ") : "Created or verified at checkout"}</Text>
                  </Flex>
                  <Space direction="vertical" align="end">
                    {offer.terms && <Text type="secondary" style={{ maxWidth: 340 }}>{offer.terms}</Text>}
                    {offer.status === "offered" && <Button size="small" icon={<EditOutlined />} onClick={() => openEditOffer(offer)}>Edit offer</Button>}
                  </Space>
                </Flex>
              </Card>;
            })}
          </Space> : <Text type="secondary">No custom Enterprise offers yet.</Text>}
        </Card>
      </PageShell>

      <PlanViewDrawer
        plan={viewing}
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        onEdit={openEdit}
      />

      <Modal
        title={mode === "create" ? "Create plan" : `Edit ${editing?.name ?? ""}`}
        open={Boolean(mode)}
        onCancel={closeModal}
        onOk={onSave}
        confirmLoading={creating || saving}
        destroyOnClose
        width={720}
        okButtonProps={{ style: { background: PRIMARY } }}
      >
        <Form form={form} layout="vertical">
          {mode === "create" && (
            <Form.Item
              name="code"
              label="Code"
              rules={[
                { required: true, message: "Required" },
                {
                  pattern: /^[A-Z][A-Z0-9_]*$/,
                  message: "UPPER_SNAKE e.g. BASIC",
                },
              ]}
              normalize={(v) => String(v || "").toUpperCase()}
            >
              <Input placeholder="BASIC" />
            </Form.Item>
          )}
          <Form.Item
            name="name"
            label="Display name"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input placeholder="Basic" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea
              rows={3}
              placeholder="Essential ticketing features…"
            />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="monthlyPriceInr" label="Monthly base price (INR, before GST)" rules={[{ required: true, message: "Enter 0 for a free plan" }]}>
                <InputNumber min={0} max={42949672} precision={0} style={{ width: "100%" }} addonBefore="₹" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="trialDays" label="Free trial (days)" rules={[{ required: true }]}>
                <InputNumber min={0} max={365} precision={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
          <Divider orientation="left">Recurring base prices by currency (before GST)</Divider>
          <Text type="secondary">INR yearly base prices are ₹9,999 for Basic, ₹24,999 for Business, and ₹49,999 for Enterprise. New custom plans default to 12× monthly. All prices are before GST.</Text>
          <Paragraph type="secondary" style={{ margin: "8px 0 0" }}>Paste an existing base Razorpay plan ID beside its currency and billing period. SupportMi verifies its amount and billing period before saving. Leave it blank to let checkout create or reuse a matching base plan; GST-inclusive plan mappings are managed separately.</Paragraph>
          <Row gutter={12} style={{ marginTop: 12 }}>
            {PRICE_CURRENCIES.map((currency) => (
              <Col xs={24} md={12} key={currency}>
                <Card size="small" title={currency} style={{ marginBottom: 10 }}>
                  <Row gutter={8}>
                    {PRICE_INTERVALS.map((interval) => (
                      <Col span={12} key={interval}>
                        <Form.Item name={priceField(currency, interval)} label={interval === "yearly" ? "Yearly" : "Monthly"}>
                          <InputNumber min={0} precision={currency === "JPY" ? 0 : 2} style={{ width: "100%" }} placeholder="Not configured" />
                        </Form.Item>
                        <Form.Item name={razorpayPlanField(currency, interval)} label="Base Razorpay plan ID">
                          <Input placeholder="Auto-created if blank" />
                        </Form.Item>
                      </Col>
                    ))}
                  </Row>
                </Card>
              </Col>
            ))}
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="supportTier" label="Support">
                <Select
                  allowClear
                  options={SUPPORT_TIER_OPTIONS}
                  placeholder="Support tier"
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="sortOrder" label="Display order">
                <InputNumber min={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>

          <Divider orientation="left">Limits</Divider>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="maxAgents" label="Users">
                <InputNumber
                  min={1}
                  style={{ width: "100%" }}
                  placeholder="Unlimited"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="maxOrgAdmins" label="Super Admins (org admins)">
                <InputNumber
                  min={1}
                  style={{ width: "100%" }}
                  placeholder="Customized"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="maxTicketsMonth" label="Tickets / month">
                <InputNumber
                  min={1}
                  style={{ width: "100%" }}
                  placeholder="Unlimited"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="maxContacts" label="Customers">
                <InputNumber
                  min={1}
                  style={{ width: "100%" }}
                  placeholder="1000+"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="storageGb"
                label="Secure Storage (GB)"
                extra="Stored as MB on the server (GB × 1024)"
              >
                <InputNumber
                  min={1}
                  style={{ width: "100%" }}
                  placeholder="Customized"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="isActive" label="Active" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item name="isPublic" label="Visible in public plan catalog" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>

          <Divider orientation="left">Included features</Divider>
          <Row gutter={[12, 8]}>
            {PLAN_FEATURE_DEFS.map((def) => (
              <Col xs={24} sm={12} key={def.key}>
                <Form.Item
                  name={def.key}
                  label={def.label}
                  valuePropName="checked"
                  style={{ marginBottom: 8 }}
                >
                  <Switch />
                </Form.Item>
              </Col>
            ))}
          </Row>
        </Form>
      </Modal>

      <Modal
        title={editingOffer ? "Edit Enterprise offer" : "Prepare a private Enterprise offer"}
        open={offerOpen}
        onCancel={() => { setOfferOpen(false); setEditingOffer(null); offerForm.resetFields(); }}
        onOk={onCreateOffer}
        confirmLoading={creatingOffer || updatingOffer}
        destroyOnClose
        width={760}
        okButtonProps={{ style: { background: PRIMARY } }}
      >
        <Paragraph type="secondary">{editingOffer ? "Changes apply to this offer without creating a duplicate. Offers can only be edited before the organization starts checkout." : "The offer is scoped to one organization and does not change its current plan. Razorpay mapping and the customer’s choice of Upgrade now or At renewal happen during checkout."}</Paragraph>
        <Form form={offerForm} layout="vertical">
          <Form.Item name="idempotencyKey" hidden><Input /></Form.Item>
          {!editingOffer && <>
            <Form.Item name="reusePlanId" label="Reuse an existing Enterprise plan (optional)">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                onChange={selectReusablePlan}
                placeholder="Create a new custom plan, or choose one to reuse"
                options={reusableEnterprisePlans.map((plan) => {
                  const price = plan.prices?.[0];
                  const limits = `${plan.maxAgents ?? "Unlimited"} users · ${plan.maxOrgAdmins ?? "Custom"} admins · ${plan.maxTicketsMonth ?? "Unlimited"} tickets/mo · ${plan.storageMb == null ? "Customized" : `${mbToGbInput(plan.storageMb)} GB`} storage`;
                  return {
                    value: plan.id,
                    label: `${plan.name} · ${price?.currency ?? ""} ${Number(price?.amount ?? 0).toLocaleString()} / ${price?.billingInterval ?? ""} · ${limits} · ${plan.code}`,
                  };
                })}
              />
            </Form.Item>
            {isReusingPlan && <Paragraph type="secondary">This offer will use the selected plan’s limits, features, price, and billing period. The organization still gets its own offer with separate expiry and terms.</Paragraph>}
          </>}
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="organizationId" label="Organization" rules={[{ required: true }]}>
                <Select showSearch optionFilterProp="label" options={organizations.map((org) => ({ value: org.id, label: `${org.name} (${org.slug})` }))} placeholder="Choose organization" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="name" label="Offer / plan name" rules={[{ required: true }, { min: 2, max: 80 }]}>
                <Input placeholder="Enterprise Custom" disabled={isReusingPlan} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="amount" label="Recurring base price (before tax)" rules={[{ required: true }]}>
                <InputNumber min={0.01} precision={2} style={{ width: "100%" }} disabled={isReusingPlan} />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item name="currency" label="Currency" rules={[{ required: true }]}>
                <Select options={PRICE_CURRENCIES.map((value) => ({ value, label: value }))} disabled={isReusingPlan} />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item name="billingInterval" label="Billing period" rules={[{ required: true }]}>
                <Select options={PRICE_INTERVALS.map((value) => ({ value, label: value }))} disabled={isReusingPlan} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="expiresAt"
                label="Offer expires (acceptance deadline)"
                extra="The organization must accept this offer and authorize checkout by this date. It does not end the subscription; after authorization, the selected billing term applies."
                rules={[{ required: true }]}
              >
                <DatePicker showTime style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="supportTier" label="Support tier">
                <Select allowClear options={SUPPORT_TIER_OPTIONS} disabled={isReusingPlan} />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="description" label="Plan description"><Input.TextArea maxLength={500} disabled={isReusingPlan} /></Form.Item>
              <Form.Item name="terms" label="Offer terms"><Input.TextArea maxLength={2000} /></Form.Item>
            </Col>
          </Row>
          <Divider orientation="left">{isReusingPlan ? "Shared plan limits" : "Custom limits (blank inherits the Enterprise template)"}</Divider>
          <Row gutter={16}>
            <Col xs={24} md={8}><Form.Item name="maxAgents" label="Users"><InputNumber min={1} style={{ width: "100%" }} disabled={isReusingPlan} /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="maxOrgAdmins" label="Org admins"><InputNumber min={1} style={{ width: "100%" }} disabled={isReusingPlan} /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="maxTicketsMonth" label="Tickets / month"><InputNumber min={1} style={{ width: "100%" }} disabled={isReusingPlan} /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="maxContacts" label="Customers"><InputNumber min={1} style={{ width: "100%" }} disabled={isReusingPlan} /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="storageGb" label="Storage (GB)"><InputNumber min={1} style={{ width: "100%" }} disabled={isReusingPlan} /></Form.Item></Col>
          </Row>
          <Divider orientation="left">{isReusingPlan ? "Shared plan features" : "Feature overrides (blank inherits the Enterprise template)"}</Divider>
          <Row gutter={[12, 0]}>{PLAN_FEATURE_DEFS.map((feature) => <Col xs={24} sm={12} key={feature.key}><Form.Item name={feature.key} label={feature.label} valuePropName="checked"><Switch disabled={isReusingPlan} /></Form.Item></Col>)}</Row>
        </Form>
      </Modal>
    </AppLayout>
  );
}
