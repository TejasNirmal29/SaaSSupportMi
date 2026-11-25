import { useMemo, useState } from "react";
import dayjs from "dayjs";
import { Space, Select, Tabs, Flex, DatePicker } from "antd";
import {
  UserOutlined,
  ShopOutlined,
  BarChartOutlined,
} from "@ant-design/icons";
import ReportsExportButton from "./ExportButton";
import { PRESET_OPTIONS, PRESET_LABELS, C } from "@features/reports/reportShared";
import {
  OverviewPanel,
  TechReportPanel,
  CustomerReportPanel,
} from "@features/reports/panels";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useBranch } from "@contexts/BranchContext";

export default function SuperAdminReports() {
  const [preset, setPreset] = useState("this_month");
  const [activeTab, setActiveTab] = useState("overview");
  const [dateRange, setDateRange] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const { branchQueryParam } = useBranch();

  const from = dateRange?.[0]?.startOf("day").toISOString();
  const to = dateRange?.[1]?.endOf("day").toISOString();

  const branchScope =
    branchQueryParam && branchQueryParam !== "all"
      ? branchQueryParam
      : undefined;

  const periodLabel = useMemo(() => {
    if (dateRange?.[0] && dateRange?.[1]) {
      return `${dateRange[0].format("DD MMM YYYY")} – ${dateRange[1].format("DD MMM YYYY")}`;
    }
    return PRESET_LABELS[preset] ?? "This month";
  }, [preset, dateRange]);

  const tabItems = [
    {
      key: "overview",
      label: (
        <Space size={6}>
          <BarChartOutlined />
          Overview
        </Space>
      ),
      children: <OverviewPanel preset={preset} from={from} to={to} />,
    },
    {
      key: "users",
      label: (
        <Space size={6}>
          <UserOutlined />
          Users
        </Space>
      ),
      children: (
        <TechReportPanel
          preset={preset}
          from={from}
          to={to}
          search={userSearch}
          onSearchChange={setUserSearch}
        />
      ),
    },
    {
      key: "customers",
      label: (
        <Space size={6}>
          <ShopOutlined />
          Customers
        </Space>
      ),
      children: (
        <CustomerReportPanel
          preset={preset}
          from={from}
          to={to}
          search={customerSearch}
          onSearchChange={setCustomerSearch}
        />
      ),
    },
  ];

  return (
    <AppLayout>
      <PageShell
        title="Reports"
        subtitle={`Ops snapshot · ${periodLabel}`}
        backPath="/super-admin/home"
        extra={
          <Flex
            align="center"
            gap={10}
            wrap="wrap"
            style={{
              position: "sticky",
              top: 0,
              zIndex: 5,
              background: "rgba(255,255,255,0.92)",
              backdropFilter: "blur(6px)",
              padding: "4px 0",
            }}
          >
            <Select
              value={preset}
              onChange={(val) => {
                setPreset(val);
                setDateRange(null);
              }}
              options={PRESET_OPTIONS}
              style={{ width: 148 }}
              disabled={Boolean(dateRange)}
            />
            <DatePicker.RangePicker
              value={dateRange}
              onChange={(range) =>
                setDateRange(range && range[0] && range[1] ? range : null)
              }
              allowClear
              style={{ width: 250 }}
              format="YYYY-MM-DD"
              disabledDate={(current) => current && current > dayjs()}
              placeholder={["From", "To"]}
            />
            <ReportsExportButton
              reportType={
                activeTab === "overview"
                  ? "overview"
                  : activeTab === "users"
                    ? "leaderboard"
                    : "site-overview"
              }
              filters={{
                ...(from && to ? { from, to } : { preset }),
                branchId: branchScope,
                ...(activeTab === "users" && userSearch
                  ? { search: userSearch }
                  : {}),
                ...(activeTab === "customers" && customerSearch
                  ? { search: customerSearch }
                  : {}),
              }}
              buttonLabel={
                activeTab === "overview"
                  ? "Export Overview"
                  : activeTab === "users"
                    ? "Export User Performance"
                    : "Export Customer Performance"
              }
            />
          </Flex>
        }
      >
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          size="middle"
          items={tabItems}
          tabBarStyle={{
            marginBottom: 16,
            borderBottom: `1px solid ${C.border}`,
          }}
        />
      </PageShell>
    </AppLayout>
  );
}
