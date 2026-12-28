import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Form,
  Input,
  List,
  Modal,
  Result,
  Select,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
  Upload,
} from "antd";
import {
  AppstoreOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LockOutlined,
  MailOutlined,
  SendOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import TrackShell from "../../components/TrackShell";
import { message } from "@components/NotificationProvider";
import { formatUploadLimit } from "@features/helpdesk/helpdeskUtils";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

const API_ROOT = String(import.meta.env.VITE_BASE_URL || "/api/v1").replace(/\/+$/, "");
const EXTERNAL_TICKET_API_BASE = `${API_ROOT}/external-tickets`;
const EXTERNAL_TICKET_TOKEN_STORAGE_KEY = "supportmi.externalTicket.accessToken";

const api = axios.create({
  baseURL: EXTERNAL_TICKET_API_BASE,
  withCredentials: true,
});

const WORK_STATUS_OPTIONS = [
  { value: "ACCEPTED", label: "Accepted" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "PARTIALLY_COMPLETED", label: "Partially Completed" },
  { value: "ON_HOLD", label: "On Hold" },
];

export default function ExternalTicketAccessPage() {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => {
    const urlToken = searchParams.get("token") || new URLSearchParams(window.location.hash.slice(1)).get("token");
    try {
      if (urlToken) {
        // Keep the single-use tab session alive after removing the token from
        // browser history, including when the vendor refreshes the OTP page.
        window.sessionStorage.setItem(EXTERNAL_TICKET_TOKEN_STORAGE_KEY, urlToken);
        return urlToken;
      }
      return window.sessionStorage.getItem(EXTERNAL_TICKET_TOKEN_STORAGE_KEY) || "";
    } catch {
      return urlToken || "";
    }
  });
  const [phase, setPhase] = useState("CHECKING"); // CHECKING | OTP | SESSION_PENDING | EXPIRED | UNAVAILABLE | READY
  const [maskedEmail, setMaskedEmail] = useState("");
  const [ticketNo, setTicketNo] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [commentText, setCommentText] = useState("");
  const [closureModalOpen, setClosureModalOpen] = useState(false);
  const [statusForm] = Form.useForm();
  const [closureForm] = Form.useForm();

  // Strip token from visible browser URL immediately
  useEffect(() => {
    const urlToken = searchParams.get("token") || new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (!urlToken) return;
    try {
      // Keep the link refreshable in the current tab before removing it from
      // browser history. If storage is unavailable, leave the URL intact.
      if (window.sessionStorage.getItem(EXTERNAL_TICKET_TOKEN_STORAGE_KEY) === urlToken) {
        const safeUrl = new URL(window.location.href);
        safeUrl.searchParams.delete("token");
        safeUrl.hash = "";
        window.history.replaceState({}, document.title, `${safeUrl.pathname}${safeUrl.search}`);
      }
    } catch { /* retaining the query is the safe fallback */ }
  }, [searchParams]);

  const loadTicket = useCallback(async () => {
    try {
      const res = await api.get("/ticket");
      const ticketData = res.data?.success === true ? res.data?.data : null;
      if (!ticketData) return false;
      try { window.sessionStorage.removeItem(EXTERNAL_TICKET_TOKEN_STORAGE_KEY); } catch { /* storage is optional */ }
      setTicket(ticketData);
      setPhase("READY");
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!token) {
        // With no pending link token, try an existing HttpOnly session.
        const hasSession = await loadTicket();
        if (hasSession || !mounted) return;
        if (mounted) setPhase("UNAVAILABLE");
        return;
      }

      // A newly opened or refreshed email link takes precedence over any
      // vendor session cookie for a different ticket in this browser.
      try {
      const res = await api.post("/access", { token });
        const d = res.data?.data;
        if (!mounted) return;
        setMaskedEmail(d?.maskedEmail || "");
        setTicketNo(d?.ticketNo || "");
        if (d?.state === "OTP_REQUIRED") setPhase("OTP");
        else if (d?.state === "EXPIRED") setPhase("EXPIRED");
        else {
          try { window.sessionStorage.removeItem(EXTERNAL_TICKET_TOKEN_STORAGE_KEY); } catch { /* storage is optional */ }
          setPhase("UNAVAILABLE");
        }
      } catch {
        if (mounted) setPhase("UNAVAILABLE");
      }
    })();
    return () => {
      mounted = false;
    };
  }, [token, loadTicket]);

  const handleRequestOtp = async () => {
    setBusy(true);
    try {
      await api.post("/request-otp", { token });
      setOtpSent(true);
      message.success(`Verification email queued for ${maskedEmail}`);
    } catch (err) {
      message.error(err.response?.data?.message || "Failed to send OTP");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode.trim()) return message.warning("Enter the 6-digit OTP");
    setBusy(true);
    try {
      const response = await api.post("/verify-otp", { token, otp: otpCode.trim() });
      if (response.data?.success !== true || response.data?.data?.verified !== true) {
        throw new Error("Email verification did not complete. Please try again.");
      }

      // The verification endpoint sets the HttpOnly session cookie. Confirm
      // that the browser accepted it by loading the ticket before reporting
      // success; otherwise keep a retry path instead of silently leaving the
      // vendor on the OTP form.
      if (await loadTicket()) {
        message.success("Email verified. Your ticket is ready.");
      } else {
        setPhase("SESSION_PENDING");
        message.warning("Email verified, but the ticket session did not load. Retry below.");
      }
    } catch (err) {
      message.error(err.response?.data?.message || "Invalid OTP");
    } finally {
      setBusy(false);
    }
  };

  const handleRetrySession = async () => {
    setBusy(true);
    try {
      if (await loadTicket()) {
        message.success("Your ticket is ready.");
      } else {
        message.error("The secure session cookie was not received. Reopen the latest access link and verify again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRenewLink = async () => {
    setBusy(true);
    try {
      await api.post("/renew-link", { token });
      message.success("A new secure access link has been queued for your registered email.");
    } catch (err) {
      message.error(err.response?.data?.message || "Unable to renew access link");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusUpdate = async (values) => {
    setBusy(true);
    try {
      await api.post("/ticket/status", values);
      message.success("Work status updated");
      statusForm.resetFields();
      await loadTicket();
    } catch (err) {
      message.error(err.response?.data?.message || "Failed to update status");
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim()) return;
    setBusy(true);
    try {
      await api.post("/ticket/comments", { body: commentText.trim() });
      setCommentText("");
      message.success("Comment added");
      await loadTicket();
    } catch (err) {
      message.error(err.response?.data?.message || "Failed to add comment");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestClosure = async () => {
    try {
      const values = await closureForm.validateFields();
      Modal.confirm({
        title: "Confirm Work Completion",
        content:
          "Are you sure you have completed the required work? Once the authorized Branch Head approves and closes this ticket, your access to this ticket will be permanently revoked.",
        okText: "Confirm Completion",
        cancelText: "Cancel",
        onOk: async () => {
          setBusy(true);
          try {
            await api.post("/ticket/request-closure", values);
            message.success("Completion submitted for Branch Head validation");
            setClosureModalOpen(false);
            closureForm.resetFields();
            await loadTicket();
          } catch (err) {
            message.error(err.response?.data?.message || "Failed to submit completion");
          } finally {
            setBusy(false);
          }
        },
      });
    } catch {
      // validation error
    }
  };

  return (
    <TrackShell actions={phase === "READY" ? (
      <Button icon={<AppstoreOutlined />} onClick={() => window.location.assign("/vendor/portal")}>
        Vendor Portal
      </Button>
    ) : null}>
      <div style={{ maxWidth: 920, margin: "24px auto", padding: "0 16px" }}>
        {phase === "CHECKING" && (
          <Card style={{ textAlign: "center", padding: 48 }}>
            <Spin size="large" />
            <Paragraph style={{ marginTop: 16 }}>Verifying secure ticket access...</Paragraph>
          </Card>
        )}

        {phase === "UNAVAILABLE" && (
          <Card>
            <Result
              status="warning"
              title="Ticket Access Unavailable"
              subTitle="This secure link is invalid, has been revoked, or the ticket has been closed."
            />
          </Card>
        )}

        {phase === "SESSION_PENDING" && (
          <Card>
            <Result
              status="warning"
              title="Email verified, ticket session not ready"
              subTitle="Your email code was accepted, but the browser could not load the secure ticket session. Retry the session check, or reopen the latest access link if this continues."
              extra={(
                <Button type="primary" loading={busy} onClick={handleRetrySession}>
                  Retry ticket access
                </Button>
              )}
            />
          </Card>
        )}

        {phase === "EXPIRED" && (
          <Card>
            <Result
              icon={<ClockCircleOutlined />}
              title="Access Link Expired"
              subTitle="Your secure access link has expired. Request a new link to continue updating this ticket."
              extra={
                <Button type="primary" loading={busy} onClick={handleRenewLink} icon={<MailOutlined />}>
                  Send New Access Link
                </Button>
              }
            />
          </Card>
        )}

        {phase === "OTP" && (
          <Card style={{ maxWidth: 480, margin: "32px auto" }}>
            <Space direction="vertical" size="middle" style={{ width: "100%" }}>
              <Title level={4} style={{ margin: 0 }}>
                <LockOutlined /> Verify Your Email
              </Title>
              <Text type="secondary">
                Ticket <strong>{ticketNo}</strong> &bull; Registered email: <strong>{maskedEmail}</strong>
              </Text>
              {!otpSent ? (
                <Button type="primary" block loading={busy} onClick={handleRequestOtp} icon={<MailOutlined />}>
                  Send Verification OTP
                </Button>
              ) : (
                <>
                  <Input
                    size="large"
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                  />
                  <Space style={{ width: "100%", justifyContent: "space-between" }}>
                    <Button type="link" onClick={handleRequestOtp} disabled={busy}>
                      Resend OTP
                    </Button>
                    <Button type="primary" loading={busy} onClick={handleVerifyOtp}>
                      Verify &amp; Open Ticket
                    </Button>
                  </Space>
                </>
              )}
            </Space>
          </Card>
        )}

        {phase === "READY" && ticket && (
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <Card>
              <Space wrap style={{ justifyContent: "space-between", width: "100%" }}>
                <div>
                  <Tag color="purple">{ticket.ticketNo}</Tag>
                  <Tag color="blue">{ticket.priority}</Tag>
                  <Tag color="gold">{ticket.vendorWorkStatus || ticket.status}</Tag>
                  <Title level={4} style={{ margin: "8px 0 0" }}>
                    {ticket.subject}
                  </Title>
                </div>
                {!ticket.pendingClosureValidation && (
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => setClosureModalOpen(true)}
                  >
                    Completed — Request Closure
                  </Button>
                )}
              </Space>

              {ticket.pendingClosureValidation && (
                <Alert
                  style={{ marginTop: 16 }}
                  type="info"
                  showIcon
                  message="Completion submitted — awaiting Branch Head validation and final closure."
                />
              )}

              <Divider />
              <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
                <Descriptions.Item label="Organization">{ticket.organizationName}</Descriptions.Item>
                <Descriptions.Item label="Vendor">{ticket.vendorName}</Descriptions.Item>
                <Descriptions.Item label="Branch">
                  {ticket.branchName} {ticket.branchCode ? `(${ticket.branchCode})` : ""}
                </Descriptions.Item>
                <Descriptions.Item label="Site Address">{ticket.branchAddress || "N/A"}</Descriptions.Item>
                <Descriptions.Item label="Site Contact">
                  {ticket.siteContactName || "N/A"} {ticket.siteContactPhone ? `(${ticket.siteContactPhone})` : ""}
                </Descriptions.Item>
                <Descriptions.Item label="Service Category">{ticket.serviceCategory || "General"}</Descriptions.Item>
                <Descriptions.Item label="SLA Deadline">
                  {ticket.slaDueAt ? new Date(ticket.slaDueAt).toLocaleString() : "N/A"}
                </Descriptions.Item>
                <Descriptions.Item label="Access Expires">
                  {ticket.accessExpiresAt ? new Date(ticket.accessExpiresAt).toLocaleDateString() : "N/A"}
                </Descriptions.Item>
              </Descriptions>

              <Divider orientation="left">Issue Description</Divider>
              <Paragraph style={{ whiteSpace: "pre-wrap" }}>{ticket.description}</Paragraph>

              {ticket.instructions && (
                <>
                  <Divider orientation="left">Special Instructions</Divider>
                  <Alert type="warning" message={ticket.instructions} />
                </>
              )}
            </Card>

            {!ticket.pendingClosureValidation && (
              <Card title="Update Work Status">
                <Form form={statusForm} layout="vertical" onFinish={handleStatusUpdate}>
                  <Form.Item name="workStatus" label="Work Status" rules={[{ required: true }]}>
                    <Select options={WORK_STATUS_OPTIONS} placeholder="Select status" />
                  </Form.Item>
                  <Form.Item name="technicianName" label="Technician Name (Optional)">
                    <Input placeholder="e.g. Rajesh Kumar" />
                  </Form.Item>
                  <Form.Item name="remarks" label="Work Remarks">
                    <TextArea rows={3} placeholder="Required for Partially Completed or On Hold" />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" loading={busy}>
                    Update Status
                  </Button>
                </Form>
              </Card>
            )}

            <Card title="Evidence & Attachments">
              <Upload
                name="attachment"
                action={`${EXTERNAL_TICKET_API_BASE}/ticket/attachments`}
                withCredentials
                accept={(ticket?.allowedAttachmentTypes || ["jpg", "jpeg", "png", "webp", "pdf"]).map((type) => `.${type}`).join(",")}
                beforeUpload={(file) => {
                  const maxBytes = ticket?.attachmentMaxFileBytes ?? 4_999_999;
                  if (file.size > maxBytes) {
                    message.error(`File exceeds the ${formatUploadLimit(maxBytes)} vendor evidence limit`);
                    return Upload.LIST_IGNORE;
                  }
                  return true;
                }}
                showUploadList={false}
                onChange={(info) => {
                  if (info.file.status === "done") {
                    message.success(`${info.file.name} uploaded`);
                    loadTicket();
                  } else if (info.file.status === "error") {
                    message.error(info.file.response?.message || "Upload failed");
                  }
                }}
              >
                <Button icon={<UploadOutlined />}>Upload Photo / Service Report (PDF)</Button>
              </Upload>
              <List
                style={{ marginTop: 16 }}
                dataSource={ticket.attachments || []}
                locale={{ emptyText: "No shared attachments yet" }}
                renderItem={(att) => (
                  <List.Item
                    actions={[
                      <a
                        key="dl"
                        href={`${EXTERNAL_TICKET_API_BASE}/ticket/attachments/${encodeURIComponent(att.id)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Download
                      </a>,
                    ]}
                  >
                    <List.Item.Meta
                      title={att.fileName}
                      description={`${att.attachmentType || "Attachment"} • ${new Date(att.createdAt).toLocaleString()}`}
                    />
                  </List.Item>
                )}
              />
            </Card>

            <Card title="Communication">
              <List
                dataSource={ticket.comments || []}
                locale={{ emptyText: "No comments yet" }}
                renderItem={(c) => (
                  <List.Item>
                    <List.Item.Meta
                      title={`${c.authorName} • ${new Date(c.createdAt).toLocaleString()}`}
                      description={<Paragraph style={{ margin: 0, whiteSpace: "pre-wrap" }}>{c.body}</Paragraph>}
                    />
                  </List.Item>
                )}
              />
              <Space.Compact style={{ width: "100%", marginTop: 12 }}>
                <Input
                  placeholder="Write a comment for the branch team..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onPressEnter={handleAddComment}
                />
                <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={handleAddComment}>
                  Send
                </Button>
              </Space.Compact>
            </Card>

            <Card title="Activity History">
              <Timeline
                items={(ticket.history || []).map((h) => ({
                  children: (
                    <div>
                      <Text strong>{h.actorName}</Text>{" "}
                      <Text type="secondary">({new Date(h.changedAt).toLocaleString()})</Text>
                      <div>{h.note || `${h.fromStatus || ""} → ${h.toStatus}`}</div>
                    </div>
                  ),
                }))}
              />
            </Card>
          </Space>
        )}

        <Modal
          title="Completed — Request Closure"
          open={closureModalOpen}
          onCancel={() => setClosureModalOpen(false)}
          onOk={handleRequestClosure}
          okText="Submit Completion"
          confirmLoading={busy}
        >
          <Form form={closureForm} layout="vertical">
            <Form.Item name="workCompleted" label="Work Completed" rules={[{ required: true, min: 5 }]}>
              <TextArea rows={3} placeholder="Describe the work completed" />
            </Form.Item>
            <Form.Item name="resolutionSummary" label="Resolution Summary" rules={[{ required: true, min: 5 }]}>
              <TextArea rows={3} placeholder="Final resolution summary" />
            </Form.Item>
            <Form.Item name="technicianName" label="Technician Name (Optional)">
              <Input placeholder="Technician who performed the work" />
            </Form.Item>
          </Form>
        </Modal>
      </div>
    </TrackShell>
  );
}
