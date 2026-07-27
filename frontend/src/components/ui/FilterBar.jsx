import { Card, Space } from "antd";

export default function FilterBar({ children, style }) {
  return (
    <Card
      bordered={false}
      style={{ borderRadius: 12, marginBottom: 16, ...style }}
    >
      <Space wrap size="middle" style={{ width: "100%" }}>
        {children}
      </Space>
    </Card>
  );
}
