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
  const assignBillingMode = Form.useWatch("billingMode", assignForm);
  const org = data?.data;
  const suspended = org?.status === "SUSPENDED";

  const plans = (plansRes?.data ?? []).filter((p) => p.isActive !== false);
  const planOptions = plans.map((p) => ({
    label: `${p.name} (${p.code})${p.monthlyPriceInr === 0 ? " · ₹0 / Custom" : ` · ₹${Number(p.monthlyPriceInr).toLocaleString("en-IN")}/mo`}`,
    value: p.code,
  }));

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
        billingInterval: values.billingInterval,
        currency: values.currency,
        billingMode: values.billingMode,
        forcePlanOverride: Boolean(values.forcePlanOverride),
        subscriptionEndsOn: values.billingMode === "platform_managed" && values.subscriptionEndsOn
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
                    currency: org.subscription?.currency ?? "INR",
                    billingMode: org.subscription?.status === "unpaid" ? "unpaid" : "platform_managed",
                    forcePlanOverride: false,
                    subscriptionEndsOn: (org.subscription?.currentEnd ?? org.subscriptionEndsOn)
                      ? dayjs(org.subscription?.currentEnd ?? org.subscriptionEndsOn)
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
                  <Tag color={STATUS_COLORS[org.status] ?? "default"}>
                    {org.status}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Plan">
                  <Tag color="blue">
                    {plan.name ?? plan.code ?? "—"}
                  </Tag>
                  {plan.monthlyPriceInr === 0 && (
                    <Tag color="purple">₹0 / Custom</Tag>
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
                    label="Users"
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
                    limit={null}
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
          initialValues={{ billingInterval: "monthly", currency: "INR", billingMode: "platform_managed", forcePlanOverride: false }}
          onFinish={handleAssignPlan}
        >
          <Form.Item
            name="planCode"
            label="Plan"
            rules={[{ required: true, message: "Select a plan" }]}
          >
            <Select
              placeholder="Select plan"
              options={planOptions}
              loading={plansLoading}
            />
          </Form.Item>
          <Form.Item name="billingInterval" label="Billing period">
            <Select options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} />
          </Form.Item>
          <Form.Item name="currency" label="Currency">
            <Select options={["INR", "USD", "EUR", "GBP", "JPY"].map(value => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="billingMode" label="Billing mode">
            <Select options={[{ value: "platform_managed", label: "Platform managed / offline" }, { value: "unpaid", label: "Unpaid — require checkout" }]} />
          </Form.Item>
          <Form.Item name="forcePlanOverride" label="Force plan override" valuePropName="checked" extra="Cancels any active Razorpay mandate immediately before assigning the plan.">
            <Switch />
          </Form.Item>
          {assignBillingMode === "platform_managed" && <Form.Item
            name="subscriptionEndsOn"
            label="Subscription validity ends on (optional)"
            extra="Set any expiration date for this organization. Leave blank for ongoing / perpetual customized access without Razorpay."
          >
            <DatePicker
              style={{ width: "100%" }}
              placeholder="Select expiration date"
              format="DD MMM YYYY"
            />
          </Form.Item>}
        </Form>
      </Modal>
    </AppLayout>
  );
}
