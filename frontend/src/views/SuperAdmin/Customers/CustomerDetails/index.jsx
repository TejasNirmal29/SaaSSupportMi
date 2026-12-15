import { useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Card,
  Tag,
  Button,
  Space,
  Typography,
  Flex,
  Skeleton,
  Popconfirm,
  Row,
  Col,
  Avatar,
  Badge,
  Table,
  Empty,
} from "antd";
import {
  EditOutlined,
  DeleteOutlined,
  PhoneOutlined,
  MailOutlined,
  EnvironmentOutlined,
  ShopOutlined,
  IdcardOutlined,
  CalendarOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import { safeExternalUrl } from "@helpers/safeUrl";
import PageShell from "@layouts/PageShell";
import {
  useGetCustomerQuery,
  useDeleteCustomerMutation,
} from "@redux/api/customerApi";
import { useGetCustomerReportQuery } from "@redux/api/reportApi";
import { useSelector } from "react-redux";
import { notification } from "@components/NotificationProvider";

const { Title, Text } = Typography;
const BRAND = "#701a40";

// Wide window so "related tickets" effectively shows all-time history
const HISTORY_FROM = new Date("2015-01-01T00:00:00.000Z").toISOString();

// ─── Info Row ─────────────────────────────────────────────────────────────────
const InfoRow = ({ icon, label, value, isCopyable = false }) => (
  <Flex
    align="start"
    gap={12}
    style={{ padding: "10px 0", borderBottom: "1px solid #fafafa" }}
  >
    <span style={{ color: BRAND, fontSize: 16, marginTop: 2 }}>{icon}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <Text
        type="secondary"
        style={{
          fontSize: 11,
          display: "block",
          textTransform: "uppercase",
          letterSpacing: "0.5px",
        }}
      >
        {label}
      </Text>
      {value ? (
        <Text
          strong
          style={{ fontSize: 14 }}
          copyable={isCopyable ? { text: String(value) } : false}
        >
          {value}
        </Text>
      ) : (
        <Text type="secondary" italic style={{ fontSize: 14 }}>
          Not Provided
        </Text>
      )}
    </div>
  </Flex>
);

// ─── Section Card ─────────────────────────────────────────────────────────────
const SectionCard = ({ title, icon, children }) => (
  <Card
    size="small"
    title={
      <Space>
        <span style={{ color: BRAND }}>{icon}</span>
        <Text strong>{title}</Text>
      </Space>
    }
    style={{ borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
  >
    {children}
  </Card>
);

const STATUS_COLORS = {
  OPEN: "gold",
  IN_PROGRESS: "blue",
  PENDING: "orange",
  CLOSED: "green",
};

// ─── Main Component ───────────────────────────────────────────────────────────
const CustomerView = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const user = useSelector((s) => s.auth?.user);
  const isAdmin = user?.role === "ORG_ADMIN";

  const { data: response, isLoading, error } = useGetCustomerQuery(id);
  const [deleteCustomer, { isLoading: isDeleting }] =
    useDeleteCustomerMutation();

  const ticketHistoryQuery = useMemo(
    () => ({
      customerId: id,
      from: HISTORY_FROM,
      to: new Date().toISOString(),
    }),
    [id],
  );
  const {
    data: reportRes,
    isFetching: isTicketsLoading,
    isError: isTicketsError,
    refetch: refetchTickets,
  } = useGetCustomerReportQuery(ticketHistoryQuery, { skip: !id });
  const recentTickets = reportRes?.data?.data?.tickets?.recentTickets ?? [];

  const c = response?.data;

  const handleDelete = async () => {
    try {
      await deleteCustomer(id).unwrap();
      notification.success({ message: "Customer deleted" });
      navigate("/super-admin/customers");
    } catch (err) {
      notification.error({
        message: "Deletion failed",
        description: err?.data?.message || "Unknown error",
      });
    }
  };

  if (error) {
    return (
      <AppLayout>
        <PageShell title="Error" backPath="/super-admin/customers">
          <Card>
            <Text type="danger">
              Failed to fetch customer data. Please try again.
            </Text>
          </Card>
        </PageShell>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageShell
        title="Customer Details"
        subtitle={c ? `Record ID: ${c.customerId}` : "Fetching…"}
        backPath="/super-admin/customers"
        extra={
          isAdmin && (
            <Space key="actions">
              <Popconfirm
                title="Delete this customer?"
                description="This action cannot be undone."
                onConfirm={handleDelete}
                okButtonProps={{ loading: isDeleting, danger: true }}
              >
                <Button danger icon={<DeleteOutlined />}>
                  Delete
                </Button>
              </Popconfirm>
              <Button
                type="primary"
                icon={<EditOutlined />}
                style={{ background: BRAND }}
                onClick={() => navigate(`/super-admin/customers/edit/${id}`)}
              >
                Edit Profile
              </Button>
            </Space>
          )
        }
      >
        {isLoading ? (
          <Skeleton active paragraph={{ rows: 14 }} />
        ) : (
          <Row gutter={[20, 20]}>
            {/* ── Left: Main Content ──────────────────────────────────── */}
            <Col xs={24} lg={16}>
              <Flex vertical gap={20}>
                {/* Profile Header */}
                <Card
                  style={{ borderRadius: 12, borderLeft: `6px solid ${BRAND}` }}
                >
                  <Row align="middle" gutter={24}>
                    <Col>
                      <Avatar
                        size={80}
                        icon={<ShopOutlined />}
                        style={{
                          backgroundColor: `${BRAND}10`,
                          color: BRAND,
                          fontSize: 32,
                        }}
                      />
                    </Col>
                    <Col flex={1}>
                      <Title level={3} style={{ margin: 0 }}>
                        {c.companyName}
                      </Title>
                      <Space
                        wrap
                        style={{ marginTop: 6 }}
                        split={<Text type="secondary">|</Text>}
                      >
                        <Text type="secondary">
                          <IdcardOutlined /> {c.customerId}
                        </Text>
                        <Tag color={c.isActive ? "green" : "red"}>
                          {c.isActive ? "ACTIVE" : "INACTIVE"}
                        </Tag>
                        <Tag color={c.portalEnabled ? "blue" : "default"}>
                          {c.portalEnabled
                            ? "Portal: can access"
                            : "Portal: cannot"}
                        </Tag>
                      </Space>
                    </Col>
                  </Row>
                </Card>

                {/* Contact & Personnel */}
                <SectionCard
                  title="Contact & Personnel"
                  icon={<PhoneOutlined />}
                >
                  <Row gutter={40}>
                    <Col xs={24} sm={12}>
                      <InfoRow
                        icon={<IdcardOutlined />}
                        label="POC Name"
                        value={c.pocName}
                      />
                      <InfoRow
                        icon={<PhoneOutlined />}
                        label="Phone Number"
                        value={c.pocPhone}
                        isCopyable
                      />
                    </Col>
                    <Col xs={24} sm={12}>
                      <InfoRow
                        icon={<MailOutlined />}
                        label="Email Address"
                        value={c.pocEmail}
                        isCopyable
                      />
                    </Col>
                  </Row>
                </SectionCard>

                {/* Address */}
                <SectionCard
                  title="Primary Address"
                  icon={<EnvironmentOutlined />}
                >
                  <Text style={{ fontSize: 15 }}>
                    {c.address || (
                      <Text type="secondary" italic>
                        No address on record
                      </Text>
                    )}
                  </Text>
                  {c.city && (
                    <div style={{ marginTop: 8 }}>
                      <Tag icon={<EnvironmentOutlined />}>{c.city}</Tag>
                    </div>
                  )}
                  {safeExternalUrl(c.gmapLink) && (
                    <div style={{ marginTop: 12 }}>
                      <Button
                        type="link"
                        href={safeExternalUrl(c.gmapLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                        icon={<EnvironmentOutlined />}
                        style={{ padding: 0 }}
                      >
                        View on Google Maps
                      </Button>
                    </div>
                  )}
                </SectionCard>

                {/* Related Tickets */}
                <SectionCard title="Related Tickets" icon={<IdcardOutlined />}>
                  <Table
                    size="small"
                    loading={isTicketsLoading}
                    dataSource={recentTickets}
                    rowKey="id"
                    pagination={false}
                    locale={{
                      emptyText: (
                        <Empty
                          description={
                            isTicketsError
                              ? "Could not load related tickets"
                              : "No tickets raised yet"
                          }
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                        >
                          {isTicketsError && (
                            <Button size="small" onClick={refetchTickets}>
                              Retry
                            </Button>
                          )}
                        </Empty>
                      ),
                    }}
                    onRow={(row) => ({
                      onClick: () =>
                        navigate(`/super-admin/tickets/${row.id}`),
                      style: { cursor: "pointer" },
                    })}
                    columns={[
                      { title: "Ticket No", dataIndex: "ticketNo", width: 120 },
                      { title: "Subject", dataIndex: "subject", ellipsis: true },
                      {
                        title: "Status",
                        dataIndex: "status",
                        width: 110,
                        render: (s) => (
                          <Tag color={STATUS_COLORS[s] ?? "default"}>{s}</Tag>
                        ),
                      },
                      {
                        title: "Priority",
                        dataIndex: "priority",
                        width: 100,
                      },
                      {
                        title: "Created",
                        dataIndex: "createdAt",
                        width: 130,
                        render: (d) =>
                          d
                            ? new Date(d).toLocaleDateString("en-IN", {
                                dateStyle: "medium",
                              })
                            : "—",
                      },
                    ]}
                  />
                </SectionCard>
              </Flex>
            </Col>

            {/* ── Right: Sidebar ──────────────────────────────────────── */}
            <Col xs={24} lg={8}>
              <Flex vertical gap={20}>
                {/* Tickets Metric */}
                <Card
                  style={{
                    borderRadius: 12,
                    textAlign: "center",
                    background: BRAND,
                  }}
                >
                  <Flex vertical align="center">
                    <Text
                      style={{ color: "rgba(255,255,255,0.7)", fontSize: 12 }}
                    >
                      TOTAL TICKETS
                    </Text>
                    <Title
                      level={1}
                      style={{ color: "white", margin: "4px 0" }}
                    >
                      {c.totalTickets ?? 0}
                    </Title>
                    <Badge
                      status="processing"
                      color="white"
                      text={
                        <span style={{ color: "white" }}>System Tracked</span>
                      }
                    />
                  </Flex>
                </Card>

                {/* Audit Trail */}
                <SectionCard title="Audit Trail" icon={<CalendarOutlined />}>
                  <InfoRow
                    icon={<CalendarOutlined />}
                    label="Created Date"
                    value={new Date(c.createdAt).toLocaleDateString("en-IN", {
                      dateStyle: "medium",
                    })}
                  />
                  <InfoRow
                    icon={<SyncOutlined />}
                    label="Last Modified"
                    value={new Date(c.updatedAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  />
                </SectionCard>
              </Flex>
            </Col>
          </Row>
        )}
      </PageShell>
    </AppLayout>
  );
};

export default CustomerView;
