import { useMemo, useState, useCallback } from "react";
import {
  Button,
  Card,
  Input,
  Modal,
  Tag,
  Typography,
} from "antd";
import {
  PlusOutlined,
  EyeOutlined,
  UnlockOutlined,
  PauseCircleOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import DataTable from "@components/DataTable";
import RowActions from "@components/ui/RowActions";
import QueryStateBoundary from "@components/ui/QueryStateBoundary";
import TableSkeleton from "@components/ui/TableSkeleton";
import Constants from "@constants";
import {
  useListOrganizationsQuery,
  useSuspendOrganizationMutation,
  useActivateOrganizationMutation,
} from "@redux/api/platformApi";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";

const { Text } = Typography;

const STATUS_COLORS = {
  ACTIVE: "green",
  SUSPENDED: "red",
  TRIAL: "blue",
};

export default function Organizations() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [modal, contextHolder] = Modal.useModal();
  const { data: orgRes, isLoading, isFetching, isError, error, refetch } =
    useListOrganizationsQuery();

  const [suspendOrg, { isLoading: suspending }] =
    useSuspendOrganizationMutation();
  const [activateOrg, { isLoading: activating }] =
    useActivateOrganizationMutation();
  const [search, setSearch] = useState("");

  const organizations = orgRes?.data ?? [];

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
        title: "Validity",
        key: "validity",
        width: 130,
        render: (_, row) =>
          row.subscription?.status === "unpaid" ? (
            <Text type="warning" style={{ fontSize: 12 }}>Awaiting payment</Text>
          ) : (row.subscription?.currentEnd ?? row.subscriptionEndsOn) ? (
            <Text style={{ fontSize: 12 }}>
              {dayjs(row.subscription?.currentEnd ?? row.subscriptionEndsOn).format("DD MMM YYYY")}
            </Text>
          ) : (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Ongoing
            </Text>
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
                suspending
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

    </AppLayout>
  );
}
