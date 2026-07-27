import { useMemo, useState, useCallback } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Tag,
  Typography,
} from "antd";
import {
  PlusOutlined,
  EyeOutlined,
  EditOutlined,
  UnlockOutlined,
  PauseCircleOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import DataTable from "@components/DataTable";
import RowActions from "@components/ui/RowActions";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import TableSkeleton from "@components/ui/TableSkeleton";
import Constants from "@constants";
import {
  useListOrganizationsQuery,
  useListPlansQuery,
  useSuspendOrganizationMutation,
  useActivateOrganizationMutation,
  useUpdateOrganizationMutation,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

const { Text } = Typography;

const STATUS_COLORS = {
  ACTIVE: "green",
  SUSPENDED: "red",
  TRIAL: "blue",
};

const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Active" },
  { value: "TRIAL", label: "Trial" },
  { value: "SUSPENDED", label: "Suspended" },
];

export default function Organizations() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [modal, contextHolder] = Modal.useModal();
  const [editForm] = Form.useForm();

  const { data: orgRes, isLoading, isFetching, isError, error, refetch } =
    useListOrganizationsQuery();
  const { data: plansRes } = useListPlansQuery();

  const [suspendOrg, { isLoading: suspending }] =
    useSuspendOrganizationMutation();
  const [activateOrg, { isLoading: activating }] =
    useActivateOrganizationMutation();
  const [updateOrg, { isLoading: updating }] = useUpdateOrganizationMutation();

  const [editingOrg, setEditingOrg] = useState(null);
  const [search, setSearch] = useState("");

  const organizations = orgRes?.data ?? [];
  const plans = plansRes?.data ?? [];

  const planOptions = useMemo(
    () =>
      plans
        .filter((p) => p.isActive !== false)
        .map((p) => ({
          label: `${p.name} (${p.code})`,
          value: p.code,
        })),
    [plans],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return organizations;
    return organizations.filter(
      (org) =>
        org.name?.toLowerCase().includes(term) ||
        org.slug?.toLowerCase().includes(term),
    );
  }, [organizations, search]);

  const handleUnlock = useCallback(
    async (org) => {
      try {
        await activateOrg(org.id).unwrap();
        notify("success", {
          message: "Organization unlocked",
          description: `${org.name} is now active.`,
        });
      } catch (err) {
        notify("error", {
          message: "Unlock failed",
          description: Helpers.errorHandler(err),
        });
      }
    },
    [activateOrg, notify],
  );

  const handleSuspend = useCallback(
    async (org) => {
      try {
        await suspendOrg(org.id).unwrap();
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
    },
    [suspendOrg, notify],
  );

  const confirmToggle = (org) => {
    const suspended = org.status === "SUSPENDED";
    modal.confirm({
      title: suspended
        ? `Unlock ${org.name}?`
        : `Suspend ${org.name}?`,
      content: suspended
        ? "The organization will regain access."
        : "Users in this org will lose access.",
      okText: suspended ? "Unlock" : "Suspend",
      okButtonProps: suspended ? undefined : { danger: true },
      onOk: () => (suspended ? handleUnlock(org) : handleSuspend(org)),
    });
  };

  const openEdit = (org) => {
    setEditingOrg(org);
    editForm.setFieldsValue({
      name: org.name,
      planCode: org.plan?.code,
      status: org.status,
    });
  };

  const closeEdit = () => {
    setEditingOrg(null);
    editForm.resetFields();
  };

  const handleSaveSubscription = async () => {
    try {
      const values = await editForm.validateFields();
      await updateOrg({
        id: editingOrg.id,
        name: values.name.trim(),
        planCode: values.planCode,
        status: values.status,
      }).unwrap();
      notify("success", { message: "Subscription updated" });
      closeEdit();
    } catch (err) {
      if (!err?.errorFields) {
        notify("error", {
          message: "Update failed",
          description: Helpers.errorHandler(err),
        });
      }
    }
  };

  const columns = useMemo(
    () => [
      {
        title: "Organization",
        dataIndex: "name",
        key: "name",
        width: 200,
      },
      {
        title: "Slug",
        dataIndex: "slug",
        key: "slug",
        width: 140,
        render: (slug) => (
          <Text type="secondary" style={{ fontSize: 12 }}>
            {slug}
          </Text>
        ),
      },
      {
        title: "Plan",
        key: "plan",
        width: 140,
        render: (_, row) => (
          <Tag color="blue">{row.plan?.name ?? row.plan?.code ?? "—"}</Tag>
        ),
      },
      {
        title: "Users",
        key: "users",
        width: 90,
        render: (_, row) => row.usage?.users ?? 0,
      },
      {
        title: "Subscription",
        dataIndex: "status",
        key: "status",
        width: 120,
        render: (status) => (
          <Tag color={STATUS_COLORS[status] ?? "default"}>{status}</Tag>
        ),
      },
      {
        title: "",
        key: "action",
        fixed: "right",
        width: 72,
        render: (_, row) => {
          const suspended = row.status === "SUSPENDED";
          return (
            <RowActions
              actions={[
                {
                  key: "view",
                  label: "View",
                  icon: <EyeOutlined />,
                  onClick: () =>
                    navigate(
                      `${Constants.Paths.PLATFORM_ORG_DETAIL}/${row.id}`,
                    ),
                },
                {
                  key: "edit",
                  label: "Edit subscription",
                  icon: <EditOutlined />,
                  onClick: () => openEdit(row),
                },
                {
                  key: "toggle",
                  label: suspended ? "Unlock" : "Suspend",
                  icon: suspended ? (
                    <UnlockOutlined />
                  ) : (
                    <PauseCircleOutlined />
                  ),
                  danger: !suspended,
                  onClick: () => confirmToggle(row),
                },
              ]}
            />
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate, activating, suspending],
  );

  return (
    <AppLayout>
      {contextHolder}
      <PageShell
        title="Company Management"
        subtitle="Manage tenant organizations and subscriptions"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_HOME}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate(Constants.Paths.PLATFORM_ORG_NEW)}
            style={{ background: "#701a40" }}
          >
            Add Company
          </Button>
        }
      >
        <Card style={{ marginBottom: 16, borderRadius: 12 }}>
          <Input.Search
            allowClear
            placeholder="Search organization or slug"
            style={{ maxWidth: 360 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Card>

        <Card styles={{ body: { padding: 0 } }} style={{ borderRadius: 12 }}>
          <QueryStateBoundary
            isLoading={isLoading}
            isError={isError}
            error={error}
            onRetry={refetch}
            errorTitle="Failed to load companies"
            loadingFallback={<TableSkeleton />}
          >
            <DataTable
              rowKey="id"
              columns={columns}
              dataSource={filtered}
              loading={
                (isFetching && !isLoading) ||
                activating ||
                suspending ||
                updating
              }
              pagination={{ pageSize: 10, showSizeChanger: true }}
              scroll={{ x: 800 }}
              onRow={(row) => ({
                onClick: () =>
                  navigate(`${Constants.Paths.PLATFORM_ORG_DETAIL}/${row.id}`),
                style: { cursor: "pointer" },
              })}
            />
          </QueryStateBoundary>
        </Card>
      </PageShell>

      <Modal
        title={editingOrg ? `Edit subscription — ${editingOrg.name}` : "Edit"}
        open={Boolean(editingOrg)}
        onCancel={closeEdit}
        onOk={handleSaveSubscription}
        confirmLoading={updating}
        destroyOnClose
        okText="Save changes"
        width={520}
      >
        <Form form={editForm} layout="vertical">
          <Form.Item
            name="name"
            label="Organization name"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input placeholder="Acme Corp" />
          </Form.Item>
          <Form.Item
            name="planCode"
            label="Subscription plan"
            rules={[{ required: true, message: "Select a plan" }]}
          >
            <Select placeholder="Select plan" options={planOptions} />
          </Form.Item>
          <Form.Item
            name="status"
            label="Subscription status"
            rules={[{ required: true, message: "Select status" }]}
          >
            <Select options={STATUS_OPTIONS} />
          </Form.Item>
        </Form>
      </Modal>
    </AppLayout>
  );
}
