import { Space, Typography } from "antd";

export default function PublicTicketLink({ publicId }) {
  if (!publicId) return null;
  const url = `${window.location.origin}/track?id=${encodeURIComponent(publicId)}`;
  return (
    <Space wrap size="small">
      <Typography.Text type="secondary">Public Ticket ID</Typography.Text>
      <Typography.Text code copyable={{ text: publicId }}>{publicId}</Typography.Text>
      <Typography.Text copyable={{ text: url }}>Tracking link</Typography.Text>
    </Space>
  );
}
