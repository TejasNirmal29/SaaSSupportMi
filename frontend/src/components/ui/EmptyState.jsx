import { Empty, Button } from "antd";

export default function EmptyState({
  title = "No data",
  description,
  actionLabel,
  onAction,
}) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <>
          <div>{title}</div>
          {description ? (
            <div style={{ marginTop: 4, opacity: 0.75 }}>{description}</div>
          ) : null}
        </>
      }
    >
      {actionLabel && onAction ? (
        <Button type="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </Empty>
  );
}
