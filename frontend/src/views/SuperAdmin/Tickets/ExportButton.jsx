import { useEffect, useMemo, useState } from "react";
import { Select, Space, Typography } from "antd";
import ExportButton from "@components/ExportButton";
import { useExportData } from "@hooks/useExportData";
import { dateRangeToParams } from "@utils/exportUtils";
import { useGetCustomerOptionsQuery } from "@redux/api/customerApi";
import { useGetAgentOptionsQuery } from "@redux/api/agentApi";
import { useGetMyBranchesQuery } from "@redux/api/branchesApi";

const { Text } = Typography;

/**
 * TicketsExportButton Component
 * Integrates export functionality for tickets
 */
const TicketsExportButton = ({ filters = {} }) => {
  const { exportData, loading, error } = useExportData("/tickets", "Tickets");
  const [customerId, setCustomerId] = useState();
  const [technicianId, setTechnicianId] = useState();
  const [branchId, setBranchId] = useState(filters.branchId);
  const { data: customersResponse, isLoading: customersLoading } =
    useGetCustomerOptionsQuery();
  const { data: techniciansResponse, isLoading: techniciansLoading } =
    useGetAgentOptionsQuery();
  const { data: branchData, isLoading: branchesLoading } =
    useGetMyBranchesQuery();

  useEffect(() => {
    setBranchId(filters.branchId);
  }, [filters.branchId]);

  const customerOptions = useMemo(
    () =>
      (customersResponse?.data ?? []).map((customer) => ({
        value: customer.id,
        label: `${customer.companyName} (${customer.customerId})`,
      })),
    [customersResponse],
  );
  const technicianOptions = useMemo(
    () =>
      (techniciansResponse?.data ?? []).map((technician) => ({
        value: technician.id,
        label: technician.fullName,
      })),
    [techniciansResponse],
  );
  const branchOptions = useMemo(
    () =>
      (branchData?.branches ?? []).map((branch) => ({
        value: branch.id,
        label: branch.code ? `${branch.name} (${branch.code})` : branch.name,
      })),
    [branchData],
  );

  const extraContent = (
    <Space direction="vertical" size={8} style={{ width: "100%" }}>
      <Text strong style={{ fontSize: 13 }}>Optional ticket filters</Text>
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="All customers"
        value={customerId}
        onChange={setCustomerId}
        options={customerOptions}
        loading={customersLoading}
        style={{ width: "100%" }}
      />
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="All technicians"
        value={technicianId}
        onChange={setTechnicianId}
        options={technicianOptions}
        loading={techniciansLoading}
        style={{ width: "100%" }}
      />
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="All branches"
        value={branchId}
        onChange={setBranchId}
        options={branchOptions}
        loading={branchesLoading}
        style={{ width: "100%" }}
      />
      <Text type="secondary" style={{ fontSize: 12 }}>
        Leave a filter empty to include all matching tickets.
      </Text>
    </Space>
  );

  const handleExport = async (format, dateRange) => {
    const listOnlyKeys = new Set([
      "page",
      "limit",
      "branchId",
      "customerId",
      "technicianId",
      "assigneeId",
      "fromDate",
      "toDate",
      "preset",
      "overdue",
    ]);
    const listFilters = Object.fromEntries(
      Object.entries(filters).filter(([key]) => !listOnlyKeys.has(key)),
    );
    await exportData(format, {
      ...listFilters,
      ...dateRangeToParams(dateRange),
      customerId,
      technicianId,
      branchId,
    });
  };

  return (
    <ExportButton
      label="Export"
      onExport={handleExport}
      loading={loading}
      error={error}
      showDateModal={true}
      extraContent={extraContent}
    />
  );
};

export default TicketsExportButton;
