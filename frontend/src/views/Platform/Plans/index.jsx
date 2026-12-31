import { useMemo, useState, useCallback } from "react";
import { useSearchAction } from "@hooks/useSearchAction";
import {
  Button,
  Card,
  Col,
  Descriptions,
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
  Popconfirm,
} from "antd";
import {
  CheckCircleFilled,
  CloseCircleFilled,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SyncOutlined,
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
  useSyncPlanRazorpayMappingsMutation,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { formatPlanAmount, isPlatformCustomPlan } from "@helpers/platformPlanPricing";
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

function priceField(currency, interval) { return ["planPrices", currency, interval]; }
function razorpayPlanField(currency, interval) { return ["razorpayPlanIds", currency, interval]; }
function defaultInrYearlyPrice(code, monthlyPrice) {
  return annualPrice(monthlyPrice, "INR");
}
function annualPrice(monthly, currency) {
  const scale = currency === "JPY" ? 1 : 100;
  return Math.round(Math.round(Number(monthly ?? 0) * scale) * 114 / 10) / scale;
}

const emptyForm = {
  code: "",
  name: "",
  description: "",
  monthlyPriceInr: 0,
  planPrices: { INR: { monthly: 0 } },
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

function PlanViewDrawer({ plan, open, onClose, onEdit, onSyncMappings, syncingMappings }) {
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
            <Descriptions.Item label="Billing prices">
              {isPlatformCustomPlan(plan) ? "Platform managed" : (plan.prices ?? []).length
                ? <Space direction="vertical" size={0}>{plan.prices.map(price =>
                  <Text key={price.id}>{formatPlanAmount(price.amount, price.currency)} / {price.billingInterval === "yearly" ? "year" : "month"}</Text>
                )}</Space> : "No prices configured"}
            </Descriptions.Item>
            <Descriptions.Item label="Free trial">{plan.trialDays ? `${plan.trialDays} days` : "None"}</Descriptions.Item>
            <Descriptions.Item label="Visibility">{plan.isPublic ? "Public catalog" : "Private"}</Descriptions.Item>
            <Descriptions.Item label="Razorpay mappings">
              <Space direction="vertical" size={2}>
                {plan.razorpayPlanId && <Text>Legacy INR / monthly: {plan.razorpayPlanId}</Text>}
                {(plan.prices ?? []).map((price) => <Text key={price.id}>Base {price.currency} / {price.billingInterval}: {Number(price.amount).toLocaleString()} · {price.razorpayPlanId || "not linked yet"}</Text>)}
                {(plan.taxPlanMappings ?? []).map((mapping) => <Text key={mapping.id}>Taxed {mapping.currency} / {mapping.billingInterval} ({mapping.taxJurisdiction} GST {mapping.taxRateBps / 100}%): {Number(mapping.grossAmount).toLocaleString()} · {mapping.razorpayPlanId}</Text>)}
                {!plan.prices?.length && !plan.taxPlanMappings?.length && !plan.razorpayPlanId && <Text type="secondary">No configured price mappings</Text>}
              </Space>
            </Descriptions.Item>
          </Descriptions>
          {!isPlatformCustomPlan(plan) && (plan.prices ?? []).some((price) => Number(price.amount) > 0) && (
            <Flex vertical gap={6} style={{ marginTop: 12 }}>
              <Popconfirm
                title="Sync Razorpay plan mappings?"
                description="SupportMi will verify or repair this plan’s base and GST-inclusive catalog mappings using the Razorpay account configured on the server. Existing subscriptions and charges will not be changed."
                okText="Sync mappings"
                cancelText="Cancel"
                onConfirm={() => onSyncMappings(plan.code)}
              >
                <Button icon={<SyncOutlined />} loading={syncingMappings}>
                  Sync Razorpay mappings
                </Button>
              </Popconfirm>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Uses the server’s configured Razorpay mode. This action does not start or cancel subscriptions.
              </Text>
            </Flex>
          )}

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
  const notify = useNotifier();
  const { data, isLoading, isFetching, isError, error, refetch } =
    useListPlansQuery();
  const [createPlan, { isLoading: creating }] = useCreatePlanMutation();
  const [updatePlan, { isLoading: saving }] = useUpdatePlanMutation();
  const [syncPlanMappings, { isLoading: syncingMappings }] = useSyncPlanRazorpayMappingsMutation();
  const [mode, setMode] = useState(null);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [form] = Form.useForm();
  const watchedPlanPrices = Form.useWatch("planPrices", form);
  const plans = useMemo(() => [...(data?.data ?? [])].filter(plan => !plan.code?.startsWith("ENT_")).sort((a, b) => {
    const order = ["BASIC", "BUSINESS", "ENTERPRISE", "CUSTOM"];
    const rank = code => order.includes(code) ? order.indexOf(code) : order.length;
    return rank(a.code) - rank(b.code) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  }), [data]);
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
        maxBranches: plan.maxBranches,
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
      const inrYearly = annualPrice(inrMonthly, "INR");
      const payload = {
        ...rest,
        monthlyPriceInr: inrMonthly,
        priceMappings: PRICE_CURRENCIES.flatMap((currency) => PRICE_INTERVALS.map((billingInterval) => ({
          currency,
          billingInterval,
          amount: currency === "INR" && billingInterval === "monthly" ? inrMonthly : currency === "INR" && billingInterval === "yearly" ? inrYearly : planPrices?.[currency]?.monthly != null ? (billingInterval === "yearly" ? annualPrice(planPrices[currency].monthly, currency) : Number(planPrices[currency].monthly)) : null,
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

  const onSyncMappings = async (code) => {
    try {
      const response = await syncPlanMappings(code).unwrap();
      const result = response?.data;
      if (result?.failed) {
        notify("warning", {
          message: "Some Razorpay mappings could not be synchronized",
          description: `${result.synced} succeeded, ${result.failed} failed. Server Razorpay mode: ${result.configuredMode}. Check the configured account and try again.`,
        });
      } else {
        notify("success", {
          message: "Razorpay mappings synchronized",
          description: `${result?.synced ?? 0} billing price mappings were verified in ${result?.configuredMode ?? "the configured"} mode. Existing subscriptions and charges were not changed.`,
        });
      }
      setViewing(null);
    } catch (error) {
      notify("error", {
        message: "Could not synchronize Razorpay mappings",
        description: error?.data?.message || "Check the server’s Razorpay configuration and try again.",
      });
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
          if (isPlatformCustomPlan(row)) return <Text type="secondary">Platform managed</Text>;
          const configuredPrices = row.prices ?? [];
          if (!configuredPrices.length) return <Text type="secondary">No prices configured</Text>;
          return (
            <Space direction="vertical" size={0} align="end">
              {configuredPrices.map((price) => (
                <Text key={`${price.currency}-${price.billingInterval}`}>
                  {formatPlanAmount(price.amount, price.currency)} / {price.billingInterval === "yearly" ? "year" : "month"}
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
          const configured = (row.prices ?? []).filter((price) => Number(price.amount) > 0);
          const linked = configured.filter((price) => price.razorpayPlanId);
          const taxMappings = row.taxPlanMappings ?? [];
          const missingPeriods = configured.some(price => !configured.some(other =>
            other.currency === price.currency && other.billingInterval !== price.billingInterval));
          const label = isPlatformCustomPlan(row) ? "Not applicable" : configured.length === 0
            ? "No paid prices"
            : missingPeriods ? "Missing billing period"
            : linked.length === configured.length
              ? "Base prices linked"
              : linked.length > 0
                ? `${linked.length} / ${configured.length} base linked`
                : taxMappings.length > 0 ? "Tax plans linked" : "Not linked";
          const color = !isPlatformCustomPlan(row) && !missingPeriods && configured.length > 0 && linked.length === configured.length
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

      </PageShell>

      <PlanViewDrawer
        plan={viewing}
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        onEdit={openEdit}
        onSyncMappings={onSyncMappings}
        syncingMappings={syncingMappings}
      />

      <Modal
        title={mode === "create" ? "Create plan" : `Edit ${editing?.name ?? ""}`}
        open={Boolean(mode)}
        onCancel={closeModal}
        onOk={onSave}
        confirmLoading={creating || saving}
        destroyOnClose
        width={720}
        centered
        styles={{ body: { maxHeight: "68vh", overflowY: "auto", paddingRight: 8 } }}
        okButtonProps={{ style: { background: PRIMARY } }}
      >
        <Form form={form} layout="vertical" onValuesChange={(changed, values) => {
          for (const currency of PRICE_CURRENCIES) {
            const monthlyChanged = changed.planPrices?.[currency]?.monthly !== undefined || (currency === "INR" && changed.monthlyPriceInr !== undefined);
            if (!monthlyChanged) continue;
            const monthly = currency === "INR" && changed.monthlyPriceInr !== undefined ? changed.monthlyPriceInr : values.planPrices?.[currency]?.monthly;
            form.setFieldValue(priceField(currency, "monthly"), monthly);
            form.setFieldValue(priceField(currency, "yearly"), monthly == null ? undefined : annualPrice(monthly, currency));
            form.setFieldValue(razorpayPlanField(currency, "yearly"), undefined);
            if (currency === "INR") form.setFieldValue("monthlyPriceInr", monthly);
          }
        }}>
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
              <Text type="secondary">Set monthly base prices in the currency section below.</Text>
            </Col>
            <Col span={12}>
              <Form.Item name="trialDays" label="Free trial (days)" rules={[{ required: true }]}>
                <InputNumber min={0} max={365} precision={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
          <Divider orientation="left">Recurring base prices by currency (before GST)</Divider>
          <Text type="secondary">Yearly base prices are calculated from monthly prices with a 5% discount. All prices are before GST.</Text>
          <Paragraph type="secondary" style={{ margin: "8px 0 0" }}>Paste an existing base Razorpay plan ID beside its currency and billing period. SupportMi verifies its amount and billing period before saving. Leave it blank to let checkout create or reuse a matching base plan; GST-inclusive plan mappings are managed separately.</Paragraph>
          <Row gutter={12} style={{ marginTop: 12 }}>
            {PRICE_CURRENCIES.map((currency) => (
              <Col xs={24} md={12} key={currency}>
                <Card size="small" title={currency} style={{ marginBottom: 10 }}>
                  <Row gutter={8}>
                    {PRICE_INTERVALS.map((interval) => (
                      <Col span={12} key={interval}>
                        {interval === "monthly" ? <Form.Item name={priceField(currency, interval)} label="Monthly">
                          <InputNumber min={0} precision={currency === "JPY" ? 0 : 2} style={{ width: "100%" }} placeholder="Not configured" />
                        </Form.Item> : <Form.Item label="Yearly · 5% off">
                          <InputNumber disabled value={watchedPlanPrices?.[currency]?.monthly == null ? null : annualPrice(watchedPlanPrices[currency].monthly, currency)} style={{ width: "100%" }} placeholder="Not configured" />
                        </Form.Item>}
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
              <Form.Item name="maxBranches" label="Branches">
                <InputNumber min={1} style={{ width: "100%" }} placeholder="Unlimited" />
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

    </AppLayout>
  );
}
