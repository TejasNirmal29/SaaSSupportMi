// src/components/TicketCategorySelect/index.jsx
//
// Dropdown for picking a ticket category (CRMMI-style TicketCategory model).
// Backed by the lightweight /ticketCategories/options endpoint.

import { useMemo } from "react";
import { Select } from "antd";
import { useGetTicketCategoryOptionsQuery } from "@redux/api/serviceApi";

export default function TicketCategorySelect({
  value,
  onChange,
  placeholder = "Select category",
  size = "large",
  allowClear = true,
  disabled = false,
  style,
}) {
  const { data, isFetching } = useGetTicketCategoryOptionsQuery();

  const options = useMemo(
    () => (data?.data ?? []).map((c) => ({ label: c.name, value: c.id })),
    [data],
  );

  return (
    <Select
      showSearch
      allowClear={allowClear}
      value={value}
      onChange={onChange}
      size={size}
      disabled={disabled}
      style={style}
      placeholder={placeholder}
      loading={isFetching}
      options={options}
      optionFilterProp="label"
      notFoundContent={isFetching ? "Loading…" : "No categories found"}
    />
  );
}
