import { memo } from "react";
import { Select } from "antd";
import { BankOutlined } from "@ant-design/icons";
import { useBranch } from "@contexts/BranchContext";

function BranchSwitcher({ style, placement = "header" }) {
  const {
    branches,
    selectedBranchId,
    setSelectedBranchId,
    canViewAll,
    isLoading,
  } = useBranch();

  if (!branches.length && !canViewAll) return null;

  const options = [
    ...(canViewAll ? [{ value: "all", label: "All branches" }] : []),
    ...branches.map((b) => ({
      value: b.id,
      label: b.code ? `${b.name} (${b.code})` : b.name,
    })),
  ];

  return (
    <Select
      size={placement === "drawer" ? "large" : "middle"}
      loading={isLoading}
      suffixIcon={<BankOutlined />}
      style={{
        minWidth: placement === "drawer" ? "100%" : 150,
        maxWidth: placement === "drawer" ? "100%" : 220,
        ...style,
      }}
      value={selectedBranchId ?? (canViewAll ? "all" : undefined)}
      onChange={(v) => setSelectedBranchId(v === "all" ? null : v)}
      options={options}
      optionFilterProp="label"
      showSearch
      popupMatchSelectWidth={false}
      aria-label="Branch"
      placeholder="Branch"
    />
  );
}

export default memo(BranchSwitcher);
