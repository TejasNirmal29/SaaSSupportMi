import { Card, Skeleton } from "antd";

/** List-page table placeholder for first paint. */
export default function TableSkeleton({ rows = 8 }) {
  return (
    <Card
      size="small"
      bordered={false}
      styles={{ body: { padding: 0 } }}
      style={{ borderRadius: 12, overflow: "hidden" }}
    >
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid var(--border-color, #f0f0f0)",
        }}
      >
        <Skeleton.Input active size="small" style={{ width: 200 }} />
      </div>
      <div style={{ padding: "8px 16px 16px" }}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton
            key={i}
            active
            title={false}
            paragraph={{ rows: 1, width: "100%" }}
            style={{ marginBottom: 12 }}
          />
        ))}
      </div>
    </Card>
  );
}
