import { Tag, Space, Typography, Button } from "antd";
import {
  ArrowRightOutlined,
} from "@ant-design/icons";
import DataTable from "@components/DataTable";
import SlaBadge from "@features/tickets/components/SlaBadge";

const { Text } = Typography;



export default function ReminderTable({
  data = [],
  loading,
  meta,
  params,
  setParams,
  onRowClick,
}) {
  const columns = [
    {
      title: "Ticket No",
      dataIndex: "ticketNo",
      width: 180,
      render: (text, record) => (
        <Space>
          <Text strong>{text}</Text>
          {record.priority === "HIGH" && <Tag color="red">High</Tag>}
        </Space>
      ),
    },
    {
      title: "Subject",
      dataIndex: "subject",
      render: (text) => (
        <Text ellipsis={{ tooltip: text }} style={{ maxWidth: 300 }}>
          {text}
        </Text>
      ),
    },
    {
      title: "Company",
      dataIndex: "companyName",
      render: (text) => <Text type="secondary">{text}</Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      width: 120,
      render: (status) => (
        <Tag color={status === "PENDING" ? "orange" : "green"}>{status}</Tag>
      ),
    },
    {
      title: "SLA",
      key: "sla",
      width: 190,
      render: (_, record) => <SlaBadge ticket={record} />,
    },
    {
      title: "",
      key: "action",
      width: 60,
      render: (_, record) => (
        <Button
          type="text"
          icon={<ArrowRightOutlined />}
          aria-label={`Open ticket ${record.ticketNo}`}
          onClick={(e) => {
            e.stopPropagation();
            onRowClick(record);
          }}
        />
      ),
    },
  ];

  return (
    <DataTable
      dataSource={data}
      columns={columns}
      loading={loading}
      rowKey="id"
      pagination={{
        current: params.page,
        pageSize: params.limit,
        total: meta?.total || 0,
        onChange: (page) => setParams({ ...params, page }),
      }}
      onRow={(record) => ({
        onClick: () => onRowClick(record),
        style: {
          cursor: "pointer",
          backgroundColor: record.isRead ? "inherit" : "#f0faff",
        },
      })}
    />
  );
}
