import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Flex,
  Form,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tag,
  Typography,
  DatePicker,
} from "antd";
import {
  UnlockOutlined,
  PauseCircleOutlined,
  EditOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import dayjs from "dayjs";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";
import {
  useGetOrganizationQuery,
  useSuspendOrganizationMutation,
  useActivateOrganizationMutation,
  useListPlansQuery,
  useAssignPlanMutation,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { availablePlanPeriods, hasPlatformPlanPrice, isPlatformCustomPlan, platformProvisioningOptions, platformPeriodOptions } from "@helpers/platformPlanPricing";
import PlatformPlanPriceSummary, { renderPlatformPlanOption } from "@components/PlatformPlanPriceSummary";

const { Text, Title } = Typography;

const STATUS_COLORS = {
  ACTIVE: "green",
  SUSPENDED: "red",
  TRIAL: "blue",
};

function UsageStat({ label, used, limit, unit = "" }) {
  const limitLabel = limit == null ? "Unlimited" : `${limit}${unit}`;
  return (
    <Card size="small" style={{ height: "100%" }}>
      <Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Text>
      <Title level={4} style={{ margin: "4px 0 0" }}>
        {used ?? 0}
        {unit}
      </Title>
      <Text type="secondary" style={{ fontSize: 12 }}>
        of {limitLabel}
      </Text>
    </Card>
  );
}

export default function OrganizationView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotifier();
  const [modal, contextHolder] = Modal.useModal();

  const { data, isLoading, isError } = useGetOrganizationQuery(id, {
    skip: !id,
  });
  const [suspendOrg, { isLoading: suspending }] =
    useSuspendOrganizationMutation();
  const [activateOrg, { isLoading: unlocking }] =
    useActivateOrganizationMutation();
  const { data: plansRes, isLoading: plansLoading } = useListPlansQuery();
  const [assignPlan, { isLoading: assigningPlan }] = useAssignPlanMutation();
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignForm] = Form.useForm();
  const assignInterval = Form.useWatch("billingInterval", assignForm) ?? "monthly";
  const assignCode = Form.useWatch("planCode", assignForm);
  const org = data?.data;
  const assignCurrency = org?.subscription?.currency ?? "INR";
  const selectedPlan = (plansRes?.data ?? []).find(p => p.code === assignCode);
  const customSelected = isPlatformCustomPlan(selectedPlan);
  const assignPeriods = availablePlanPeriods(selectedPlan, assignCurrency);
  const suspended = org?.status === "SUSPENDED";

  const plans = (plansRes?.data ?? []).filter((p) => p.isActive !== false);
  const planOptions = platformProvisioningOptions(plans, assignCurrency, org?.plan?.code);

  const adminColumns = useMemo(
    () => [
      { title: "Name", dataIndex: "name", key: "name" },
      { title: "Email", dataIndex: "email", key: "email" },
      { title: "Phone", dataIndex: "phone", key: "phone" },
      {
        title: "Status",
        dataIndex: "isActive",
        key: "isActive",
        render: (active) => (
          <Tag color={active ? "green" : "default"}>
            {active ? "Active" : "Inactive"}
          </Tag>
        ),
      },
    ],
    [],
  );

  const handleUnlock = async () => {
    try {
      await activateOrg(id).unwrap();
      notify("success", {
        message: "Organization unlocked",
        description: `${org?.name ?? "Company"} is now active.`,
      });
    } catch (err) {
      notify("error", {
        message: "Unlock failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const handleSuspend = async () => {
    try {
      await suspendOrg(id).unwrap();
      notify("success", {
        message: "Organization suspended",
        description: "Users in this org will lose access.",
      });
    } catch (err) {
      notify("error", {
        message: "Action failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const confirmToggle = () => {
    modal.confirm({
      title: suspended ? `Unlock ${org?.name}?` : `Suspend ${org?.name}?`,
      content: suspended
        ? "The organization will regain access."
        : "Users in this org will lose access.",
      okText: suspended ? "Unlock" : "Suspend",
      okButtonProps: suspended ? undefined : { danger: true },
      onOk: () => (suspended ? handleUnlock() : handleSuspend()),
    });
  };

  const handleAssignPlan = async (values) => {
    try {
      await assignPlan({
        id,
        planCode: values.planCode,
        billingInterval: customSelected ? "monthly" : values.billingInterval,
        currency: assignCurrency,
        billingMode: customSelected ? "platform_managed" : "unpaid",
        forcePlanOverride: Boolean(values.forcePlanOverride),
        subscriptionEndsOn: customSelected && values.subscriptionEndsOn
          ? values.subscriptionEndsOn.toISOString()
          : null,
      }).unwrap();
      notify("success", {
        message: "Plan assigned",
        description: `Plan and validity updated for ${org?.name ?? "organization"}.`,
      });
      setAssignModalOpen(false);
    } catch (err) {
      notify("error", {
        message: "Assignment failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const usage = org?.usage ?? {};
  const plan = org?.plan ?? {};
  const storageMb =
    usage.storageUsedMb ??
    (usage.storageUsedBytes != null
      ? Math.floor(Number(usage.storageUsedBytes) / (1024 * 1024))
      : 0);

  return (
    <AppLayout>
      {contextHolder}
      <PageShell
        title={org?.name ?? "Company"}
        subtitle={org ? `Slug: ${org.slug}` : "Loading…"}
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_COMPANIES}
        extra={
          org ? (
            <Space wrap>
              <Button
                icon={<EditOutlined />}
                onClick={() => {
                  assignForm.resetFields();
                  assignForm.setFieldsValue({
                    planCode: plan.code,
                    billingInterval: org.subscription?.billingInterval ?? "monthly",
                    forcePlanOverride: false,
                    subscriptionEndsOn: isPlatformCustomPlan(plan)
                      ? ((org.subscription?.currentEnd ?? org.subscriptionEndsOn) &&
                          dayjs(org.subscription?.currentEnd ?? org.subscriptionEndsOn).isAfter(dayjs())
                        ? dayjs(org.subscription?.currentEnd ?? org.subscriptionEndsOn) : dayjs().add(1, "year"))
                      : null,
                  });
                  setAssignModalOpen(true);
                }}
              >
                Assign Plan & Validity
              </Button>
              <Button
                type={suspended ? "primary" : "default"}
                danger={!suspended}
                icon={
                  suspended ? <UnlockOutlined /> : <PauseCircleOutlined />
                }
                loading={unlocking || suspending}
                onClick={confirmToggle}
                style={
                  suspended
                    ? { background: "#16a34a", borderColor: "#16a34a" }
                    : undefined
                }
              >
                {suspended ? "Unlock" : "Suspend"}
              </Button>
            </Space>
          ) : null
        }
      >
        {isLoading ? (
          <Flex justify="center" style={{ padding: 48 }}>
            <Spin size="large" />
          </Flex>
        ) : isError || !org ? (
          <Card>
            <Text type="danger">Company not found.</Text>
            <div style={{ marginTop: 12 }}>
              <Button onClick={() => navigate(Constants.Paths.PLATFORM_COMPANIES)}>
                Back to companies
              </Button>
            </div>
          </Card>
        ) : (
          <Flex vertical gap={16}>
            <Card title="Overview">
              <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
                <Descriptions.Item label="Name">{org.name}</Descriptions.Item>
                <Descriptions.Item label="Slug">{org.slug}</Descriptions.Item>
                <Descriptions.Item label="Subscription">
                  <Tag color={org.subscription?.status === "unpaid" ? "orange" : (STATUS_COLORS[org.status] ?? "default")}>
                    {org.subscription?.status === "unpaid" ? "UNPAID" : org.status}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Plan">
                  <Tag color="blue">
                    {plan.name ?? plan.code ?? "—"}
                  </Tag>
                  {isPlatformCustomPlan(plan) && (
                    <Tag color="purple">Platform managed</Tag>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Validity">
                  {org.subscription?.status === "unpaid" ? "Awaiting payment" :
                    (org.subscription?.currentEnd ?? org.subscriptionEndsOn)
                      ? dayjs(org.subscription?.currentEnd ?? org.subscriptionEndsOn).format("DD MMM YYYY")
                      : "Ongoing / Managed"}
                </Descriptions.Item>
                {org.subscription && <Descriptions.Item label="Billing period">
                  {org.subscription.billingInterval} · {org.subscription.currency}
                </Descriptions.Item>}
                <Descriptions.Item label="Created">
                  {dayjs(org.createdAt).format("DD MMM YYYY HH:mm")}
                </Descriptions.Item>
                <Descriptions.Item label="Updated">
                  {dayjs(org.updatedAt).format("DD MMM YYYY HH:mm")}
                </Descriptions.Item>
              </Descriptions>
            </Card>

            <Card title="Usage & limits">
              <Row gutter={[12, 12]}>
                <Col xs={12} md={8} lg={4}>
                  <UsageStat
                    label="Agents"
                    used={usage.agents}
                    limit={plan.maxAgents}
                  />
                </Col>
                <Col xs={12} md={8} lg={4}>
                  <UsageStat
                    label="Customers"
                    used={usage.contacts}
                    limit={plan.maxContacts}
                  />
                </Col>
                <Col xs={12} md={8} lg={4}>
                  <UsageStat
                    label="Tickets"
                    used={usage.ticketsThisMonth ?? usage.tickets}
                    limit={plan.maxTicketsMonth}
                  />
                </Col>
                <Col xs={12} md={8} lg={4}>
                  <UsageStat
                    label="Users"
                    used={org._count?.users ?? usage.users}
                    limit={plan.maxAgents}
                  />
                </Col>
                <Col xs={12} md={8} lg={4}>
                  <UsageStat
                    label="Storage"
                    used={storageMb}
                    limit={plan.storageMb}
                    unit=" MB"
                  />
                </Col>
              </Row>
            </Card>

            <Card title="Organization admins">
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={org.users ?? []}
                columns={adminColumns}
                locale={{ emptyText: "No org admins" }}
              />
            </Card>
          </Flex>
        )}
      </PageShell>

      <Modal
        title={`Assign Plan & Validity — ${org?.name ?? ""}`}
        open={assignModalOpen}
        onCancel={() => setAssignModalOpen(false)}
        onOk={() => assignForm.submit()}
        confirmLoading={assigningPlan}
        destroyOnClose
      >
        <Form
          form={assignForm}
          layout="vertical"
          initialValues={{ billingInterval: "monthly", forcePlanOverride: false }}
          onFinish={handleAssignPlan}
        >
          <Form.Item
            name="planCode"
            label="Plan"
            dependencies={["billingInterval"]}
            rules={[
              { required: true, message: "Select a plan" },
              { validator: (_, code) => !code || (plans.find(p => p.code === code)?.isPublic !== false || isPlatformCustomPlan({ code })) && hasPlatformPlanPrice(plans.find(p => p.code === code), assignCurrency, assignInterval)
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
                const periods = availablePlanPeriods(plan, assignCurrency);
                assignForm.setFieldsValue({
                  billingInterval: periods.includes(assignInterval) ? assignInterval : periods[0] ?? "monthly",
                  subscriptionEndsOn: isPlatformCustomPlan(plan) ? dayjs().add(1, "year") : null,
                });
              }}
            />
          </Form.Item>
          {!customSelected && (assignCode ? <Form.Item name="billingInterval" label="Billing period" rules={[{ required: true }]}>
            <Select options={platformPeriodOptions(selectedPlan, assignCurrency)} />
          </Form.Item> : <Form.Item label="Billing period"><Select disabled placeholder="Select a plan first" /></Form.Item>)}
          {assignCode && !customSelected && assignPeriods.includes(assignInterval) && selectedPlan?.isPublic !== false &&
            <PlatformPlanPriceSummary planCode={assignCode} billingInterval={assignInterval} currency={assignCurrency} country={org?.billingCountry ?? "UNKNOWN"} />}
          <Form.Item name="forcePlanOverride" label="Force plan override" valuePropName="checked" extra="Cancels any active Razorpay mandate immediately before assigning the plan.">
            <Switch />
          </Form.Item>
          {customSelected && <Form.Item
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
          </Form.Item>}
        </Form>
      </Modal>
    </AppLayout>
  );
}
