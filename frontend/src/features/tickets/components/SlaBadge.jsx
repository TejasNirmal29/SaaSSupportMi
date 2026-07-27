import { Tag, Tooltip } from "antd";
import { ClockCircleOutlined } from "@ant-design/icons";
import { useSelector } from "react-redux";
import { hasPlanFeature } from "@helpers/permissions";

const SLA_COLORS = {
  breached: "red",
  warning: "orange",
  ok: "green",
  none: "default",
};

const SLA_LABELS = {
  breached: "SLA breached",
  warning: "SLA warning",
  ok: "SLA on track",
  none: "No SLA",
};

export default function SlaBadge({ ticket, style }) {
  const user = useSelector((state) => state.auth.user);
  if (!hasPlanFeature(user, "sla")) return null;
  if (!ticket) return null;

  const status = ticket.slaStatus || "none";
  if (status === "none" && !ticket.slaDueAt) return null;

  const dueText = ticket.slaDueAt
    ? new Date(ticket.slaDueAt).toLocaleString()
    : "";
  const label =
    status === "ok" && dueText
      ? `Due ${dueText}`
      : status === "warning" && dueText
        ? `Due ${dueText}`
        : SLA_LABELS[status] || "SLA";

  return (
    <Tooltip title={dueText ? `SLA due: ${dueText}` : label}>
      <Tag
        icon={<ClockCircleOutlined />}
        color={SLA_COLORS[status] || "default"}
        style={{ borderRadius: 12, ...style }}
      >
        {label}
      </Tag>
    </Tooltip>
  );
}
