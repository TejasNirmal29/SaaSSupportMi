import { Select, Tooltip } from "antd";
import { StarOutlined } from "@ant-design/icons";
import { useListSavedViewsQuery } from "@redux/api/helpdeskApi";

function viewSummary(filters = {}) {
  const parts = [
    filters.status,
    filters.priority,
    filters.overdue ? "Overdue" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "All tickets";
}

/** Apply a user's saved ticket filters without duplicating filter logic in pages. */
export default function TicketSavedViewsSelect({ onApply, style }) {
  const { data: views = [], isFetching } = useListSavedViewsQuery();

  return (
    <Tooltip title="Apply a saved ticket view">
      <Select
        allowClear
        showSearch
        loading={isFetching}
        placeholder={
          <>
            <StarOutlined /> Saved view
          </>
        }
        aria-label="Apply saved ticket view"
        style={{ width: 210, maxWidth: "100%", ...style }}
        optionFilterProp="label"
        options={views.map((view) => ({
          value: view.id,
          label: `${view.name} — ${viewSummary(view.filters)}`,
        }))}
        onChange={(id) => {
          const view = views.find((item) => item.id === id);
          if (view) onApply?.(view.filters ?? {});
        }}
      />
    </Tooltip>
  );
}
