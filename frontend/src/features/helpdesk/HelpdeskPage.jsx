import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs } from "antd";
import {
  DashboardOutlined,
  FilterOutlined,
  MessageOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import HelpdeskDashboardTab from "@features/helpdesk/components/HelpdeskDashboardTab";
import HelpdeskSlaTab from "@features/helpdesk/components/HelpdeskSlaTab";
import HelpdeskSavedViewsTab from "@features/helpdesk/components/HelpdeskSavedViewsTab";
import HelpdeskCannedTab from "@features/helpdesk/components/HelpdeskCannedTab";

export default function HelpdeskPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useSelector((s) => s.auth?.user);
  const isOrgAdmin = user?.role === "ORG_ADMIN";

  const rawTab = searchParams.get("tab") || "dashboard";
  const activeTab = ["dashboard", "settings", "views", "canned"].includes(rawTab)
    ? rawTab
    : "dashboard";

  const tabItems = useMemo(
    () => [
      {
        key: "dashboard",
        label: (
          <span>
            <DashboardOutlined /> Dashboard
          </span>
        ),
        children: <HelpdeskDashboardTab />,
      },
      {
        key: "settings",
        label: (
          <span>
            <SettingOutlined /> SLA settings
          </span>
        ),
        children: <HelpdeskSlaTab canEdit={isOrgAdmin} />,
      },
      {
        key: "views",
        label: (
          <span>
            <FilterOutlined /> Saved views
          </span>
        ),
        children: <HelpdeskSavedViewsTab />,
      },
      {
        key: "canned",
        label: (
          <span>
            <MessageOutlined /> Canned responses
          </span>
        ),
        children: <HelpdeskCannedTab canManage={isOrgAdmin} />,
      },
    ],
    [isOrgAdmin],
  );

  return (
    <AppLayout>
      <PageShell
        title="Helpdesk"
        subtitle="SLA performance, saved views, and canned responses"
        backPath="/super-admin/home"
      >
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setSearchParams({ tab: key })}
          items={tabItems}
          destroyInactiveTabPane
        />
      </PageShell>
    </AppLayout>
  );
}
