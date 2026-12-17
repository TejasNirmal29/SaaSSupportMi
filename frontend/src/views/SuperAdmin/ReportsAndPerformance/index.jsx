import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
import SlaPerformancePanel from "@features/reports/panels/SlaPerformancePanel";
import VendorReportPanel from "@features/reports/VendorReportPanel";
import { useGetReportCapabilitiesQuery } from "@redux/api/reportApi";
import { useSelector } from "react-redux";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

export default function SuperAdminReports() {
  const [preset, setPreset] = useState("this_month");
  const [params, setParams] = useSearchParams();
  const [dateRange, setDateRange] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [vendorSearch, setVendorSearch] = useState("");
  const { branchQueryParam } = useBranch();
  const user = useSelector((state) => state.auth?.user);
  const canViewReports = hasPermission(user, P.REPORTS_READ) && hasPlanFeature(user, "reports");
  const { data: capabilities } = useGetReportCapabilitiesQuery(undefined, {
    skip: !canViewReports, refetchOnMountOrArgChange: true,
  });
  const showVendors = canViewReports && capabilities?.vendors === true;
  const requestedTab = params.get("tab");
  const availableTabs = ["overview", "users", "customers", ...(showVendors ? ["vendors"] : []),
    ...(hasPlanFeature(user, "sla") ? ["sla"] : [])];
  const activeTab = availableTabs.includes(requestedTab) ? requestedTab : "overview";
  const setActiveTab = tab => {
    const next = new URLSearchParams(params);
    next.set("tab", tab);
    setParams(next);
  };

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
    ...(showVendors ? [{
      key: "vendors",
      label: <Space size={6}><ShopOutlined />Vendors</Space>,
      children: <VendorReportPanel preset={preset} from={from} to={to}
        search={vendorSearch} onSearchChange={setVendorSearch} />,
    }] : []),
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
    ...(hasPlanFeature(user, "sla")
      ? [{ key: "sla", label: "SLA Performance", children: <SlaPerformancePanel /> }]
      : []),
  ];

  return (
    <AppLayout>
      <PageShell
        title="Reports"
        subtitle={activeTab === "sla" ? "SLA performance snapshot" : `Ops snapshot · ${periodLabel}`}
        backPath="/super-admin/home"
        extra={activeTab !== "sla" ? (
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
            {(activeTab !== "vendors" || hasPermission(user, P.REPORTS_EXPORT)) && <ReportsExportButton
              reportType={
                activeTab === "overview"
                  ? "overview"
                  : activeTab === "users"
                    ? "leaderboard"
                  : activeTab === "vendors" ? "vendors"
                    : activeTab === "customers"
                      ? "site-overview"
                      : "overview"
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
                ...(activeTab === "vendors" && vendorSearch.trim()
                  ? { search: vendorSearch.trim() } : {}),
              }}
              buttonLabel={
                activeTab === "overview"
                  ? "Export Overview"
                  : activeTab === "users"
                    ? "Export User Performance"
                    : activeTab === "vendors" ? "Export Vendors"
                    : activeTab === "customers"
                      ? "Export Customer Performance"
                      : "Export Overview"
              }
            />}
          </Flex>
        ) : null}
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
