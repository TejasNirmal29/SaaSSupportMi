import { Tag, Tooltip } from "antd";
import { TICKET_CHANNEL } from "@constants/tickets";

/** Friendly channel tag for lists and ticket detail. */
export default function TicketChannelTag({
  channel,
  fulfillmentType,
  vendorAssignments,
  style,
  showTooltip = true,
}) {
  const isVendorTicket = channel === "VENDOR"
    || fulfillmentType === "EXTERNAL_VENDOR"
    || (Array.isArray(vendorAssignments) && vendorAssignments.some((assignment) => assignment?.isActive !== false));
  const cfg = (isVendorTicket
    ? { label: "Vendor", color: "purple", hint: "Ticket assigned to an external vendor" }
    : TICKET_CHANNEL[channel]) ?? {
    label: channel || "—",
    color: "default",
    hint: "",
  };

  const tag = (
    <Tag
      color={cfg.color}
      style={{ borderRadius: 20, fontSize: 11, margin: 0, ...style }}
    >
      {cfg.label}
    </Tag>
  );

  if (!showTooltip || !cfg.hint) return tag;
  return <Tooltip title={cfg.hint}>{tag}</Tooltip>;
}

export function formatTicketParty(ticket) {
  if (ticket?.channel === "INTERNAL") {
    return (
      ticket.requestedByUser?.name ||
      ticket.createdByUser?.name ||
      "Internal"
    );
  }
  return ticket?.customer?.companyName || "—";
}
