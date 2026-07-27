import { Flex, Tag, Typography } from "antd";
import { TrophyOutlined } from "@ant-design/icons";

const { Text } = Typography;

export const C = {
  brand: "#701a40",
  success: "#15803d",
  warn: "#d97706",
  danger: "#dc2626",
  purple: "#7c3aed",
  sky: "#0284c7",
  border: "#e2e8f0",
  muted: "#64748b",
};

export const CARD_STYLE = {
  borderRadius: 12,
  border: `1px solid ${C.border}`,
  boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
};

export const fmt = (n) => (n ?? 0).toLocaleString();

export const PRESET_OPTIONS = [
  { label: "Today", value: "today" },
  { label: "Yesterday", value: "yesterday" },
  { label: "This Week", value: "this_week" },
  { label: "Last Week", value: "last_week" },
  { label: "This Month", value: "this_month" },
  { label: "Last Month", value: "last_month" },
];

export const PRESET_LABELS = Object.fromEntries(
  PRESET_OPTIONS.map((o) => [o.value, o.label]),
);

export function KpiCard({
  icon,
  label,
  value,
  sub,
  color = C.brand,
  suffix = "",
}) {
  return (
    <div
      style={{
        background: "#fff",
        borderRadius: 12,
        border: `1px solid ${C.border}`,
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
        padding: "12px 14px",
        height: "100%",
        overflow: "hidden",
        borderTop: `3px solid ${color}`,
      }}
    >
      <Flex gap={10} align="flex-start">
        {icon ? (
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              flexShrink: 0,
              background: `${color}14`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 15,
              color,
            }}
          >
            {icon}
          </div>
        ) : null}
        <div style={{ minWidth: 0 }}>
          <Text type="secondary" style={{ fontSize: 11, display: "block" }}>
            {label}
          </Text>
          <Flex align="baseline" gap={3}>
            <Text strong style={{ fontSize: 20, lineHeight: 1.15, color }}>
              {value ?? 0}
            </Text>
            {suffix ? (
              <Text type="secondary" style={{ fontSize: 11 }}>
                {suffix}
              </Text>
            ) : null}
          </Flex>
          {sub ? (
            <Text type="secondary" style={{ fontSize: 11 }}>
              {sub}
            </Text>
          ) : null}
        </div>
      </Flex>
    </div>
  );
}

/** Accepts `status` or legacy `s` */
export function StatusTag({ status, s }) {
  const value = status ?? s;
  const MAP = {
    OPEN: ["orange", "Open"],
    IN_PROGRESS: ["blue", "In progress"],
    PENDING: ["gold", "Pending"],
    CLOSED: ["green", "Closed"],
    // legacy report aliases
    DONE: ["green", "Closed"],
  };
  const [color, label] = MAP[value] ?? ["default", value ?? "—"];
  return (
    <Tag color={color} style={{ margin: 0, fontWeight: 600 }}>
      {label}
    </Tag>
  );
}

/** Accepts `priority` or legacy `p` */
export function PriorityTag({ priority, p }) {
  const value = priority ?? p;
  const MAP = {
    URGENT: ["magenta", "Urgent"],
    HIGH: ["red", "High"],
    MEDIUM: ["blue", "Medium"],
    NORMAL: ["blue", "Normal"],
    LOW: ["green", "Low"],
  };
  const [color, label] = MAP[value] ?? ["default", value ?? "—"];
  return (
    <Tag color={color} style={{ margin: 0 }}>
      {label}
    </Tag>
  );
}

export function RankBadge({ rank }) {
  if (rank === 1)
    return <TrophyOutlined style={{ color: "#faad14", fontSize: 17 }} />;
  if (rank === 2)
    return <TrophyOutlined style={{ color: "#bfbfbf", fontSize: 16 }} />;
  if (rank === 3)
    return <TrophyOutlined style={{ color: "#d46b08", fontSize: 15 }} />;
  return (
    <Text type="secondary" style={{ fontSize: 12 }}>
      #{rank}
    </Text>
  );
}

export function CompletionBar({ rate }) {
  const n = rate ?? 0;
  const color = n >= 75 ? C.success : n >= 40 ? C.warn : C.danger;
  return (
    <Flex align="center" gap={6}>
      <div
        style={{
          width: 60,
          height: 6,
          borderRadius: 3,
          background: "#f1f5f9",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${Math.min(n, 100)}%`,
            height: "100%",
            background: color,
            borderRadius: 3,
            transition: "width 0.4s ease",
          }}
        />
      </div>
      <Text style={{ color, fontWeight: 700, fontSize: 11, minWidth: 30 }}>
        {n}%
      </Text>
    </Flex>
  );
}
