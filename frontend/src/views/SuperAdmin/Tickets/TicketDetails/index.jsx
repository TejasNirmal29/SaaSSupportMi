import PublicTicketLink from "@components/PublicTicketLink";
// src/views/SuperAdmin/Tickets/TicketView.jsx
import { useState } from "react";
import {
  Row,
  Col,
  Typography,
  Tag,
  Space,
  Button,
  Divider,
  Timeline,
  Spin,
  Result,
  Flex,
  Avatar,
  Dropdown,
  Grid,
  Modal,
} from "antd";
import {
  CheckCircleOutlined,
  HistoryOutlined,
  EnvironmentOutlined,
  FileImageOutlined,
  ToolOutlined,
  ArrowLeftOutlined,
  FileTextOutlined,
  ApartmentOutlined,
  UserAddOutlined,
  EditOutlined,
  TagOutlined,
  SyncOutlined,
  CrownOutlined,
  MoreOutlined,
  DeleteOutlined,
  PhoneOutlined,
} from "@ant-design/icons";
import { useParams, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import GstDownloadButton from "@components/GstDownloadButton";
import {
  useGetTicketQuery,
  useGetTicketHistoryQuery,
  useDeleteTicketMutation,
} from "@redux/api/ticketApi";
import CloseTicketModal from "@components/CloseTicketModal";
import PartialDoneModal from "@components/PartialDoneModal";
import AssignUserModal from "@components/AssignUserModal";
import TicketCommentsPanel from "@features/tickets/components/TicketCommentsPanel";
import TicketAttachmentsPanel from "@features/tickets/components/TicketAttachmentsPanel";
import TicketVendorPanel from "@features/tickets/TicketVendorPanel";
import SlaBadge from "@features/tickets/components/SlaBadge";
import TicketChannelTag from "@features/tickets/components/TicketChannelTag";
import TicketPartyCard from "@features/tickets/components/TicketPartyCard";
import {
  ticketMapUrl,
  ticketActionPermissions,
} from "@features/tickets/ticketDetailShared";
import {
  TicketKV as KV,
  TicketSectionCard as SCard,
  getTicketCreatorInfo as getCreatorInfo,
  getTicketClosedBy as getClosedBy,
  TICKET_DETAIL_BRAND as BRAND,
} from "@features/tickets/components/TicketDetailPrimitives";
import { useNotifier } from "@components/NotificationProvider";
import Helper from "@helpers/common";
const { Text, Paragraph, Title } = Typography;

import Constants from "@constants";

const BRAND_LIGHT = "#f9f0f4";
const SUCCESS = "#3B6D11";
const SUCCESS_LIGHT = "#f0f7e6";
const CYAN = "#0891b2";

const STATUS_CONFIG = Object.fromEntries(
  Object.entries(Constants.TicketStatusMeta).map(([k, v]) => [
    k,
    { color: v.antColor, label: v.label },
  ]),
);
const PRIORITY_CONFIG = Object.fromEntries(
  Object.entries(Constants.TicketPriorityMeta).map(([k, v]) => [
    k,
    { color: v.hex, bg: v.bg, label: v.label },
  ]),
);
// ── Page ─────────────────────────────────────────────────────────────────────
export default function AdminTicketView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotifier();

  const { useBreakpoint } = Grid;
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const { user } = useSelector((state) => state.auth);

  const [closeModal, setCloseModal] = useState(false);
  const [partialModal, setPartialModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);

  const { data: res, isLoading, isError, error, refetch } = useGetTicketQuery(id);
  const { data: histRes, isLoading: loadHist } = useGetTicketHistoryQuery(id);
  const [deleteTicket, { isLoading: isDeleting }] = useDeleteTicketMutation();

  const ticket = res;
  const history = histRes ?? [];

  const handleDelete = async () => {
    try {
      await deleteTicket(id).unwrap();
      setDeleteModal(false);
      notify("success", {
        message: "Ticket Deleted",
        description: `Ticket ${ticket.ticketNo} has been deleted successfully.`,
      });
      navigate("/super-admin/tickets");
    } catch (err) {
      setDeleteModal(false);
      notify("error", {
        message: "Delete Failed",
        description:
          Helper.errorHandler(err) ||
          "An error occurred while deleting the ticket.",
      });
    }
  };

  if (isLoading) return <Spin fullscreen tip="Loading ticket..." />;
  if (isError || !ticket) {
    const statusCode = Number(error?.status ?? error?.originalStatus ?? error?.response?.status);
    const isNotFound = statusCode === 404 || (!isError && !ticket);
    return (
      <AppLayout>
        <Result
          status={isNotFound ? "404" : "error"}
          title={isNotFound ? "Ticket Not Found" : "Unable to load ticket"}
          subTitle={isNotFound ? undefined : Helper.errorHandler(error)}
          extra={
            <Flex gap={8} justify="center">
              {!isNotFound && <Button onClick={() => refetch()}>Retry</Button>}
              <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>Go Back</Button>
            </Flex>
          }
        />
      </AppLayout>
    );
  }
  const mapUrl = ticketMapUrl(ticket);
  const { canUpdate, canAssign, canClose, canDelete } = ticketActionPermissions(
    user,
  );
  const isResolved = ticket.status === "CLOSED";

  const actionItems = [
    mapUrl && {
      key: "navigate",
      label: (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
            mapUrl,
          )}`}
          target="_blank"
          rel="noreferrer"
        >
          Navigate
        </a>
      ),
      icon: <EnvironmentOutlined />,
    },
    !isResolved && canUpdate && {
      key: "edit",
      label: "Edit",
      icon: <EditOutlined />,
      onClick: () => navigate(`/super-admin/tickets/${id}/edit`),
    },
    !isResolved && canAssign && {
      key: "assign",
      label: "Assign",
      icon: <UserAddOutlined />,
      onClick: () => setAssignModal(true),
    },
    !isResolved && canUpdate && {
      key: "partial",
      label: "Partial",
      icon: <SyncOutlined />,
      onClick: () => setPartialModal(true),
    },
    !isResolved && canClose && {
      key: "close",
      label: "Close",
      icon: <CheckCircleOutlined />,
      onClick: () => setCloseModal(true),
    },
    canDelete && {
      key: "delete",
      label: "Delete",
      icon: <DeleteOutlined />,
      onClick: () => setDeleteModal(true),
      danger: true,
    },
  ].filter(Boolean);

  const creator = getCreatorInfo(ticket);
  const closedBy = getClosedBy(ticket, history);
  const priority = PRIORITY_CONFIG[ticket.priority] ?? PRIORITY_CONFIG.MEDIUM;
  const status = STATUS_CONFIG[ticket.status] ?? STATUS_CONFIG.PENDING;

  return (
    <AppLayout>
      <PageShell
        title={
          <Flex align="center" gap={12}>
            <span
              style={{
                fontFamily: "monospace",
                fontSize: 20,
                fontWeight: 700,
                color: BRAND,
              }}
            >
              {ticket.ticketNo}
            </span>
            <TicketChannelTag channel={ticket.channel} fulfillmentType={ticket.fulfillmentType} vendorAssignments={ticket.vendorAssignments} />
          </Flex>
        }
        subtitle={
          <Flex align="center" gap={8} wrap="wrap" style={{ marginTop: 4 }}>
            <PublicTicketLink publicId={ticket.publicId} />
            <Tag
              color={status.color}
              style={{ borderRadius: 20, fontWeight: 600, fontSize: 12 }}
            >
              {status.label}
            </Tag>
            <Tag
              style={{
                borderRadius: 20,
                fontWeight: 600,
                fontSize: 12,
                color: priority.color,
                background: priority.bg,
                border: `1px solid ${priority.color}33`,
              }}
            >
              {priority.label} Priority
            </Tag>
            <SlaBadge ticket={ticket} />
            {ticket.serviceLocation && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                <EnvironmentOutlined style={{ marginRight: 4 }} />
                {ticket.serviceLocation}
              </Text>
            )}
          </Flex>
        }
        backPath="/super-admin/tickets"
        extra={
          actionItems.length > 0 && (isMobile ? (
            <Dropdown menu={{ items: actionItems }} trigger={["click"]}>
              <Button aria-label="Ticket actions" icon={<MoreOutlined />} style={{ borderRadius: 8 }}>
                Actions
              </Button>
            </Dropdown>
          ) : (
            <Flex gap={8} wrap="wrap" justify="flex-end">
              {mapUrl && (
                <Button
                  size="middle"
                  icon={<EnvironmentOutlined />}
                  href={mapUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ borderRadius: 8 }}
                >
                  Navigate
                </Button>
              )}

              {!isResolved && canUpdate && (
                <Button
                  size="middle"
                  icon={<EditOutlined />}
                  onClick={() => navigate(`/super-admin/tickets/${id}/edit`)}
                  style={{ borderRadius: 8 }}
                >
                  Edit
                </Button>
              )}

              {!isResolved && canAssign && (
                <Button
                  size="middle"
                  icon={<UserAddOutlined />}
                  onClick={() => setAssignModal(true)}
                  style={{ borderRadius: 8 }}
                >
                  Assign
                </Button>
              )}

              {!isResolved && canUpdate && (
                <Button
                  size="middle"
                  icon={<SyncOutlined />}
                  onClick={() => setPartialModal(true)}
                  style={{ borderRadius: 8, borderColor: CYAN, color: CYAN }}
                >
                  Partial
                </Button>
              )}

              {!isResolved && canClose && (
                <Button
                  size="middle"
                  danger
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  onClick={() => setCloseModal(true)}
                  style={{ borderRadius: 8 }}
                >
                  Close
                </Button>
              )}

              {canDelete && (
                <Button
                  size="middle"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => setDeleteModal(true)}
                  style={{ borderRadius: 8 }}
                >
                  Delete
                </Button>
              )}
            </Flex>
          ))
        }
      >
        <Row gutter={[16, 16]}>
          {/* ── LEFT COLUMN ─────────────────────────────────────────────────── */}
          <Col xs={24} lg={16}>
            <Space direction="vertical" size={14} style={{ width: "100%" }}>
              {/* Issue */}
              <SCard
                icon={<FileTextOutlined />}
                title="Ticket Details"
                extra={
                  <Flex gap={6}>
                    {ticket.category && (
                      <Tag
                        color="purple"
                        style={{ borderRadius: 20, fontSize: 11 }}
                      >
                        {ticket.category.name}
                      </Tag>
                    )}
                    <TicketChannelTag channel={ticket.channel} fulfillmentType={ticket.fulfillmentType} vendorAssignments={ticket.vendorAssignments} />
                  </Flex>
                }
              >
                <Title
                  level={4}
                  style={{ margin: "10px 0 4px", color: "#111827" }}
                >
                  {ticket.subject}
                </Title>
                {ticket.description ? (
                  <Paragraph
                    style={{
                      color: "#6b7280",
                      lineHeight: 1.7,
                      marginBottom: 0,
                    }}
                  >
                    {ticket.description}
                  </Paragraph>
                ) : (
                  <Text type="secondary" italic>
                    No description provided.
                  </Text>
                )}
                {ticket.secondaryPhone && (
                  <>
                    <Divider style={{ margin: "12px 0" }} />
                    <Flex align="center" gap={8}>
                      <PhoneOutlined style={{ color: BRAND }} />
                      <Text style={{ fontSize: 13 }}>
                        On-site Contact:{" "}
                        <Text strong>{ticket.secondaryPhone}</Text>
                      </Text>
                    </Flex>
                  </>
                )}
              </SCard>

              {/* Resolution */}
              {isResolved && ticket.resolution && (
                <SCard
                  icon={<CheckCircleOutlined />}
                  title="Resolution Details"
                  style={{ borderLeft: `3px solid ${SUCCESS}` }}
                >
                  <div>
                    <Text
                      style={{
                        fontSize: 11,
                        color: "#9ca3af",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                      }}
                    >
                      Resolution
                    </Text>
                    <Paragraph
                      style={{ margin: "4px 0 0", color: "#374151", whiteSpace: "pre-wrap" }}
                    >
                      {ticket.resolution}
                    </Paragraph>
                  </div>
                  {closedBy && (
                    <Flex
                      align="center"
                      gap={8}
                      style={{
                        marginTop: 12,
                        padding: "10px 12px",
                        background: SUCCESS_LIGHT,
                        borderRadius: 8,
                      }}
                    >
                      {closedBy.type === "EMPLOYEE" ? (
                        <ToolOutlined style={{ color: SUCCESS }} />
                      ) : (
                        <CrownOutlined style={{ color: SUCCESS }} />
                      )}
                      <Text style={{ fontSize: 13, color: SUCCESS }}>
                        Closed by{" "}
                        <Text strong style={{ color: SUCCESS }}>
                          {closedBy.name}
                        </Text>{" "}
                        (
                        {closedBy.type === "EMPLOYEE"
                          ? "Employee"
                          : "Admin"}
                        )
                      </Text>
                      {ticket.closedAt && (
                        <Text
                          type="secondary"
                          style={{ fontSize: 11, marginLeft: "auto" }}
                        >
                          {new Date(ticket.closedAt).toLocaleString()}
                        </Text>
                      )}
                    </Flex>
                  )}
                </SCard>
              )}

              {/* Proof Photos */}
              {ticket.proofPhotoUrls?.length > 0 && (
                <SCard
                  icon={<FileImageOutlined />}
                  title={`Proof photos (${ticket.proofPhotoUrls.length})`}
                >
                  <Flex gap={10} wrap="wrap" style={{ paddingTop: 8 }}>
                    {ticket.proofPhotoUrls.map((path, i) => (
                      <GstDownloadButton
                        key={i}
                        storedPath={path}
                        type="proof"
                      />
                    ))}
                  </Flex>
                </SCard>
              )}

              {/* Activity Log */}
              <SCard icon={<HistoryOutlined />} title="Activity Log">
                {loadHist ? (
                  <Flex justify="center" style={{ padding: 24 }}>
                    <Spin />
                  </Flex>
                ) : history.length === 0 ? (
                  <Text type="secondary" italic>
                    No history yet.
                  </Text>
                ) : (
                  <Timeline
                    style={{ paddingTop: 12 }}
                    items={history.map((h, i) => ({
                      color:
                        h.toStatus === "CLOSED"
                          ? SUCCESS
                          : h.toStatus === "IN_PROGRESS"
                            ? CYAN
                            : BRAND,
                      dot:
                        i === history.length - 1 ? (
                          <div
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background:
                                h.toStatus === "CLOSED" ? SUCCESS : BRAND,
                              boxShadow: `0 0 0 3px ${h.toStatus === "CLOSED" ? SUCCESS_LIGHT : BRAND_LIGHT}`,
                            }}
                          />
                        ) : undefined,
                      children: (
                        <div style={{ paddingBottom: 4 }}>
                          <Flex justify="space-between" align="center">
                            <Flex align="center" gap={8}>
                              <Tag
                                color={
                                  STATUS_CONFIG[h.toStatus]?.color ?? "default"
                                }
                                style={{
                                  borderRadius: 20,
                                  fontSize: 11,
                                  margin: 0,
                                }}
                              >
                                {h.toStatus.replace("_", " ")}
                              </Tag>
                              <Text style={{ fontSize: 12, color: "#374151" }}>
                                by{" "}
                                <Text
                                  strong
                                  style={{
                                    color:
                                      h.actorType === "USER"
                                        ? BRAND
                                        : "#1d4ed8",
                                  }}
                                >
                                  {h.actorName}
                                </Text>{" "}
                                <Text type="secondary" style={{ fontSize: 11 }}>
                                  (
                                  {h.actorType === "USER"
                                    ? "Staff"
                                    : "Customer"}
                                  )
                                </Text>
                              </Text>
                            </Flex>
                            <Text
                              type="secondary"
                              style={{ fontSize: 11, whiteSpace: "nowrap" }}
                            >
                              {new Date(h.changedAt).toLocaleString()}
                            </Text>
                          </Flex>
                          {h.note && (
                            <div
                              style={{
                                marginTop: 6,
                                padding: "6px 10px",
                                background: "#f8fafc",
                                borderRadius: 6,
                                borderLeft: `3px solid ${BRAND}44`,
                                fontSize: 12,
                                color: "#6b7280",
                              }}
                            >
                              {h.note}
                            </div>
                          )}
                        </div>
                      ),
                    }))}
                  />
                )}
              </SCard>

              <TicketVendorPanel ticket={ticket} onRefresh={refetch} />
              <TicketCommentsPanel ticketId={id} categoryId={ticket.categoryId} />
              <TicketAttachmentsPanel ticketId={id} channel={ticket?.channel} fulfillmentType={ticket?.fulfillmentType} />
            </Space>
          </Col>

          {/* ── RIGHT SIDEBAR ────────────────────────────────────────────────── */}
          <Col xs={24} lg={8}>
            <Space direction="vertical" size={14} style={{ width: "100%" }}>
              <TicketPartyCard
                ticket={ticket}
                showContact
                SCard={SCard}
              />

              {/* Ticket Info */}
              <SCard icon={<TagOutlined />} title="Ticket Info">
                <div style={{ paddingTop: 4 }}>
                  <KV
                    label="Ticket No"
                    value={
                      <Text style={{ fontFamily: "monospace", color: BRAND }}>
                        {ticket.ticketNo}
                      </Text>
                    }
                  />
                  <KV
                    label="Source"
                    value={
                      <Tag style={{ borderRadius: 20, fontSize: 11 }}>
                        {ticket.source?.replace("_", " ")}
                      </Tag>
                    }
                  />
                  <KV label="Category" value={ticket.category?.name ?? "—"} />
                  <KV label="Department" value={ticket.department?.name ?? "—"} />
                  <KV
                    label="Channel"
                    value={<TicketChannelTag channel={ticket.channel} fulfillmentType={ticket.fulfillmentType} vendorAssignments={ticket.vendorAssignments} />}
                  />
                  <KV
                    label="Priority"
                    value={
                      <Tag
                        style={{
                          borderRadius: 20,
                          fontSize: 11,
                          margin: 0,
                          color: priority.color,
                          background: priority.bg,
                          border: `1px solid ${priority.color}44`,
                        }}
                      >
                        {priority.label}
                      </Tag>
                    }
                  />
                  <KV
                    label="Status"
                    value={
                      <Tag
                        color={status.color}
                        style={{ borderRadius: 20, fontSize: 11, margin: 0 }}
                      >
                        {status.label}
                      </Tag>
                    }
                  />
                  <KV
                    label="Created"
                    value={new Date(ticket.createdAt).toLocaleDateString(
                      "en-IN",
                      { day: "numeric", month: "short", year: "numeric" },
                    )}
                  />
                  {ticket.closedAt && (
                    <KV
                      label="Closed"
                      value={new Date(ticket.closedAt).toLocaleDateString(
                        "en-IN",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    />
                  )}
                </div>
              </SCard>

              {/* Staff Attribution */}
              <SCard icon={<ApartmentOutlined />} title="Staff Attribution">
                <div style={{ paddingTop: 4 }}>
                  <KV
                    label="Assignees"
                    value={
                      ticket.ticketAssignments &&
                      ticket.ticketAssignments.length > 0 ? (
                        <Flex
                          align="center"
                          gap={8}
                          justify="flex-end"
                          wrap="wrap"
                        >
                          {ticket.ticketAssignments.map((assignment, i) => (
                            <Flex
                              key={assignment.id || i}
                              align="center"
                              gap={4}
                            >
                              <Avatar
                                size={18}
                                style={{ background: BRAND, fontSize: 10 }}
                              >
                                {assignment.technician?.fullName?.[0]?.toUpperCase()}
                              </Avatar>
                              <span style={{ fontSize: 12 }}>
                                {assignment.technician?.fullName}
                              </span>
                              {i < ticket.ticketAssignments.length - 1 && (
                                <span style={{ color: "#d1d5db" }}>•</span>
                              )}
                            </Flex>
                          ))}
                        </Flex>
                      ) : ticket.technician ? (
                        <Flex align="center" gap={6} justify="flex-end">
                          <Avatar
                            size={18}
                            style={{ background: BRAND, fontSize: 10 }}
                          >
                            {ticket.technician.fullName[0]}
                          </Avatar>
                          <span>{ticket.technician.fullName}</span>
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            #{ticket.technician.employeeId ?? ticket.technician.techId}
                          </Text>
                        </Flex>
                      ) : (
                        <Tag style={{ borderRadius: 20, fontSize: 11 }}>
                          Unassigned
                        </Tag>
                      )
                    }
                  />
                  <KV
                    label="Created By"
                    value={
                      <Flex align="center" gap={6} justify="flex-end">
                        <span
                          style={{
                            fontSize: 12,
                            color:
                              creator.role === "Staff" ? BRAND : "#1d4ed8",
                          }}
                        >
                          {creator.icon}
                        </span>
                        <span>{creator.name}</span>
                        <Tag
                          style={{
                            borderRadius: 20,
                            fontSize: 10,
                            margin: 0,
                            lineHeight: "16px",
                            padding: "0 6px",
                          }}
                        >
                          {creator.role}
                        </Tag>
                      </Flex>
                    }
                  />
                  {ticket.assignedBy && (
                    <KV
                      label="Dispatched By"
                      value={
                        <Flex align="center" gap={6} justify="flex-end">
                          <CrownOutlined
                            style={{ color: "#1d4ed8", fontSize: 12 }}
                          />
                          <span>{ticket.assignedBy.name}</span>
                        </Flex>
                      }
                    />
                  )}
                  {isResolved && closedBy && (
                    <KV
                      label="Closed By"
                      value={
                        <Flex align="center" gap={6} justify="flex-end">
                          {closedBy.type === "EMPLOYEE" ? (
                            <ToolOutlined
                              style={{ color: SUCCESS, fontSize: 12 }}
                            />
                          ) : (
                            <CrownOutlined
                              style={{ color: SUCCESS, fontSize: 12 }}
                            />
                          )}
                          <span style={{ color: SUCCESS }}>
                            {closedBy.name}
                          </span>
                          <Tag
                            color={
                              closedBy.type === "EMPLOYEE"
                                ? "volcano"
                                : "blue"
                            }
                            style={{
                              borderRadius: 20,
                              fontSize: 10,
                              margin: 0,
                              lineHeight: "16px",
                              padding: "0 6px",
                            }}
                          >
                            {closedBy.type === "EMPLOYEE" ? "Employee" : "Admin"}
                          </Tag>
                        </Flex>
                      }
                    />
                  )}
                </div>
              </SCard>
            </Space>
          </Col>
        </Row>
      </PageShell>

      {closeModal && (
        <CloseTicketModal
          ticket={ticket}
          isAdmin
          onClose={() => {
            setCloseModal(false);
            refetch();
          }}
        />
      )}
      {partialModal && (
        <PartialDoneModal
          ticket={ticket}
          onClose={() => {
            setPartialModal(false);
            refetch();
          }}
          role="ORG_ADMIN"
        />
      )}
      {assignModal && (
        <AssignUserModal
          ticket={ticket}
          onClose={() => {
            setAssignModal(false);
            refetch();
          }}
        />
      )}

      <Modal
        title="Delete Ticket"
        open={deleteModal}
        onCancel={() => setDeleteModal(false)}
        footer={[
          <Button key="cancel" onClick={() => setDeleteModal(false)}>
            Cancel
          </Button>,
          <Button
            key="delete"
            danger
            type="primary"
            loading={isDeleting}
            onClick={handleDelete}
          >
            Delete Ticket
          </Button>,
        ]}
      >
        <p>
          Are you sure you want to soft-delete ticket{" "}
          <strong>{ticket?.ticketNo}</strong>?
        </p>
        <p style={{ color: "#6b7280", fontSize: 12 }}>
          The ticket will be hidden from lists and can be restored later by a
          system admin.
        </p>
      </Modal>
    </AppLayout>
  );
}
