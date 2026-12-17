import { Space } from "antd";

export default function FilterBar({ children, style }) {
  return (
    <div style={{ marginBottom: 16, ...style }}>
      <Space wrap size="middle" style={{ width: "100%" }}>
        {children}
      </Space>
    </div>
  );
}
