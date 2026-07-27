import { Card } from "antd";

export default function TableCard({ children, className, style }) {
  return (
    <Card
      className={className}
      bordered={false}
      styles={{ body: { padding: 0 } }}
      style={{ borderRadius: 12, overflow: "hidden", ...style }}
    >
      {children}
    </Card>
  );
}
