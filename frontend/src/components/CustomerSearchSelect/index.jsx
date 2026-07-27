// src/components/CustomerSearchSelect.jsx
//
// A smart customer search select that:
//   - Debounces 400ms before querying
//   - Shows rich option cards: company, POC, phone, city, category, product categories
//   - Highlights what matched (phone / email / GST / name) with a subtle badge
//   - Min 2 chars before querying (matches backend limit check)
//   - Works as a controlled or uncontrolled Form.Item child
//   - Calls onSelect(id, customerObject) so parent can use the full record

import { useState, useMemo } from "react";
import { Select, Tag, Typography, Flex, Avatar, Spin } from "antd";
import { useSelector } from "react-redux";
import {
  SearchOutlined,
  PhoneOutlined,
  EnvironmentOutlined,
} from "@ant-design/icons";
import { useDebounce } from "use-debounce";
import {
  useSearchCustomersQuery,
  useSearchCustomersLiteQuery,
} from "@redux/api/customerApi";

const { Text } = Typography;

// ── What field likely matched — shown as a small badge ───────────────────────
function guessMatchBadge(customer, q) {
  if (!q || q.length < 2) return null;
  const ql = q.toLowerCase();
  if (customer.pocPhone?.includes(q)) return { label: "Phone", color: "blue" };
  if (customer.pocEmail?.toLowerCase().includes(ql))
    return { label: "Email", color: "purple" };
  if (customer.customerId?.toLowerCase().includes(ql))
    return { label: "ID", color: "cyan" };
  if (customer.pocName?.toLowerCase().includes(ql))
    return { label: "POC", color: "geekblue" };
  if (customer.city?.toLowerCase().includes(ql))
    return { label: "City", color: "green" };
  if (customer.companyName?.toLowerCase().includes(ql))
    return { label: "Company", color: "default" };
  return null;
}

// ── Rich option card ──────────────────────────────────────────────────────────
function CustomerOption({ customer, query }) {
  const badge = guessMatchBadge(customer, query);

  return (
    <div style={{ padding: "6px 2px" }}>
      {/* Top row: avatar + company + match badge */}
      <Flex align="center" gap={10}>
        <Avatar
          size={32}
          style={{
            background: "#701a4015",
            color: "#701a40",
            fontWeight: 700,
            fontSize: 13,
            flexShrink: 0,
          }}
        >
          {customer.companyName?.[0]?.toUpperCase() ?? "?"}
        </Avatar>

        <div style={{ flex: 1, minWidth: 0 }}>
          <Flex align="center" gap={6} style={{ marginBottom: 2 }}>
            <Text
              strong
              ellipsis
              style={{ fontSize: 13, color: "#111827", maxWidth: 180 }}
            >
              {customer.companyName}
            </Text>
            {badge && (
              <Tag
                color={badge.color}
                style={{
                  fontSize: 10,
                  padding: "0 5px",
                  lineHeight: "16px",
                  margin: 0,
                  flexShrink: 0,
                }}
              >
                {badge.label}
              </Tag>
            )}
          </Flex>

          {/* Detail chips */}
          <Flex gap={10} wrap="wrap">
            {customer.pocName && (
              <Text style={{ fontSize: 11, color: "#6b7280" }}>
                👤 {customer.pocName}
              </Text>
            )}
            {customer.pocPhone && (
              <Text style={{ fontSize: 11, color: "#6b7280" }}>
                <PhoneOutlined style={{ marginRight: 3 }} />
                {customer.pocPhone}
              </Text>
            )}
            {customer.city && (
              <Text style={{ fontSize: 11, color: "#6b7280" }}>
                <EnvironmentOutlined style={{ marginRight: 3 }} />
                {customer.city}
              </Text>
            )}
          </Flex>
        </div>
      </Flex>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function CustomerSearchSelect({
  value,
  onChange,
  onSelect,
  placeholder = "Search by company, POC, phone, email or GST…",
  size = "large",
  disabled = false,
  style,
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedQ] = useDebounce(searchTerm, 400);

  const shouldQuery = debouncedQ.length >= 2;

  const user = useSelector((state) => state.auth?.user ?? state.AUTH?.user);
  const isEmployee = user?.role === "EMPLOYEE";

  // call both hooks but skip appropriately so hooks are unconditional
  const params = { q: debouncedQ, limit: 10 };
  const fullRes = useSearchCustomersQuery(params, {
    skip: !shouldQuery || isEmployee,
  });
  const liteRes = useSearchCustomersLiteQuery(params, {
    skip: !shouldQuery || !isEmployee,
  });

  const isFetching = fullRes.isFetching || liteRes.isFetching;

  const customers = useMemo(() => {
    const data = isEmployee ? liteRes.data?.data : fullRes.data?.data;
    return Array.isArray(data) ? data : [];
  }, [fullRes.data, liteRes.data, isEmployee]);

  // Build Select options from the result list
  const options = useMemo(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: c.companyName, // shown in the input box after selection
        customer: c, // carried through to optionRender + onSelect
      })),
    [customers],
  );

  const handleSelect = (id, opt) => {
    onChange?.(id);
    onSelect?.(id, opt.customer);
  };

  const handleClear = () => {
    setSearchTerm("");
    onChange?.(undefined);
    onSelect?.(undefined, null);
  };

  return (
    <Select
      showSearch
      allowClear
      filterOption={false} // server-side search, not client-side filter
      value={value}
      size={size}
      disabled={disabled}
      style={style}
      placeholder={
        <span style={{ color: "#9ca3af" }}>
          <SearchOutlined style={{ marginRight: 6 }} />
          {placeholder}
        </span>
      }
      notFoundContent={
        isFetching ? (
          <Flex justify="center" style={{ padding: 16 }}>
            <Spin size="small" />
          </Flex>
        ) : searchTerm.length < 2 ? (
          <div style={{ padding: "12px 16px", color: "#9ca3af", fontSize: 13 }}>
            Type at least 4 characters to search
          </div>
        ) : (
          <div style={{ padding: "12px 16px", color: "#9ca3af", fontSize: 13 }}>
            No customers found for "{searchTerm}"
          </div>
        )
      }
      options={options}
      optionRender={(opt) => (
        <CustomerOption customer={opt.data?.customer} query={searchTerm} />
      )}
      optionLabelProp="label"
      onSearch={setSearchTerm}
      onSelect={handleSelect}
      onClear={handleClear}
      loading={isFetching}
      dropdownStyle={{ padding: "4px 0" }}
      listHeight={360} // taller dropdown to show rich cards properly
    />
  );
}
