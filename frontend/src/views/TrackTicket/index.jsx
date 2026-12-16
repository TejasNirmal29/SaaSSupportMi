import { useEffect, useState } from "react";
import {
  Button,
  Card,
  Flex,
  Form,
  Input,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  MessageOutlined,
  SearchOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import TrackShell from "@components/TrackShell";
import { useLazyTrackTicketQuery } from "@redux/api/publicApi";
import Helpers from "@helpers/common";
import https from "@services/https";
import Constants from "@constants";
import { BRAND_PRIMARY as BRAND } from "@config/theme/tokens";

const { Title, Text } = Typography;

export default function TrackTicketPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm();
  const [trigger] = useLazyTrackTicketQuery();

  const [loading, setLoading] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [hasResult, setHasResult] = useState(false);

  const [lookup, setLookup] = useState(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  async function runLookup(query, updateUrl = true) {
    setLoading(true);
    setErrorMsg(null);
    setNotice("");
    setTicket(null);
    setHasResult(false);
    if (updateUrl) {
      setSearchParams(query.publicId ? { id: query.publicId } : { org: query.orgSlug, ticket: query.ticketNo }, { replace: true });
    }
    try {
      const res = await trigger(query, false).unwrap();
      setLookup(query);
      setTicket(res?.data ?? null);
      setHasResult(true);
    } catch (err) {
      setErrorMsg(Helpers.errorHandler(err) || "Ticket not found.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    const id = searchParams.get("id");
    const org = searchParams.get("org");
    const ticketNo = searchParams.get("ticket");
    const proof = new URLSearchParams(window.location.hash.slice(1)).get("verify");
    if (proof) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setLoading(true);
      https.post("/public/tickets/verify", { token: proof })
        .then(res => { setTicket(res.data); setHasResult(true); })
        .catch(err => setErrorMsg(Helpers.errorHandler(err) || "Verification link expired."))
        .finally(() => setLoading(false));
    } else if (id) {
      form.setFieldsValue({ publicId: id });
      void runLookup({ publicId: id }, false);
    } else if (org && ticketNo) {
      void runLookup({ orgSlug: org, ticketNo }, false);
    }
    // Initial deep links are processed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFinish = (values) => void runLookup({ publicId: values.publicId.trim().toUpperCase() });

  async function requestVerification() {
    if (!lookup) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await https.post("/public/tickets/verification", lookup);
      setNotice(res.message || "Check the contact email for a verification link.");
    } catch (err) { setErrorMsg(Helpers.errorHandler(err) || "Unable to request verification."); }
    finally { setSending(false); }
  }

  const resetLookup = () => {
    setTicket(null);
    setLookup(null);
    setNotice("");
    setErrorMsg(null);
    setHasResult(false);
    form.resetFields();
    setSearchParams({}, { replace: true });
  };

  const statusMeta =
    Constants.TicketStatusMeta[ticket?.status] ?? {
      antColor: "default",
      label: ticket?.status,
    };
  const priorityMeta =
    Constants.TicketPriorityMeta[ticket?.priority] ?? {
      color: "default",
      label: ticket?.priority,
    };

  const showDetail = hasResult && ticket && !loading;
  const showForm = !showDetail;

  return (
    <TrackShell
      centered={showForm || loading}
      maxWidth={showDetail ? 900 : 480}
      actions={
        <Button
          type="link"
          onClick={() => navigate(Constants.AuthPaths.LOGIN_HUB)}
          style={{ color: BRAND, paddingRight: 0 }}
        >
          Sign in
        </Button>
      }
    >
      {loading && (
        <Flex justify="center" style={{ padding: 48 }}>
          <Spin size="large" />
        </Flex>
      )}

      {!loading && showForm && (
        <Card
          style={{
            borderRadius: 14,
            boxShadow: "0 8px 32px rgba(112, 26, 64, 0.08)",
            border: "1px solid #e8ecf1",
          }}
          styles={{ body: { padding: "32px 28px 28px" } }}
        >
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <div
              style={{
                width: 52,
                height: 52,
                margin: "0 auto 14px",
                borderRadius: 12,
                background: `${BRAND}12`,
                color: BRAND,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
              }}
            >
              <SafetyCertificateOutlined />
            </div>
            <Title level={3} style={{ marginBottom: 6 }}>
              Track your ticket
            </Title>
            <Text type="secondary">
              Enter the public Ticket ID from your confirmation email.
            </Text>
          </div>

          {errorMsg && (
            <Card
              size="small"
              style={{
                marginBottom: 16,
                background: "#fef2f2",
                borderColor: "#fecaca",
              }}
            >
              <Text type="danger">{errorMsg}</Text>
            </Card>
          )}

          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
            onFinish={onFinish}
          >
            <Form.Item name="publicId" label="Public Ticket ID"
              extra="Ticket numbers look like TKT-20260723-001. Public IDs start with SM-. Use the public ID from your email or open your original tracking link."
              rules={[
              { required: true, message: "Public Ticket ID is required" },
              { pattern: /^SM-[0-9A-F]{32}$/i, message: "Enter a valid public Ticket ID" },
            ]}>
              <Input placeholder="Public ID for ticket TKT-…" size="large" style={{ fontFamily: "monospace" }} />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              icon={<SearchOutlined />}
              style={{
                height: 48,
                background: BRAND,
                borderColor: BRAND,
                marginTop: 8,
              }}
            >
              Track ticket
            </Button>
          </Form>
        </Card>
      )}

      {!loading && showDetail && (
        <>
          <Button
            type="link"
            icon={<ArrowLeftOutlined />}
            onClick={resetLookup}
            style={{ color: BRAND, marginBottom: 8, paddingLeft: 0 }}
          >
            Track another ticket
          </Button>

          <Card style={{ marginBottom: 16, borderRadius: 14 }}>
            <Flex justify="space-between" align="start" wrap="wrap" gap={12}>
              <div>
                <Text
                  type="secondary"
                  style={{ fontFamily: "monospace", fontSize: 13 }}
                >
                  {ticket.ticketNo}
                </Text>
                <Title level={3} style={{ margin: "4px 0 8px" }}>
                  {ticket.verified ? ticket.subject : "Ticket status"}
                </Title>
                <Space wrap>
                  <Tag color={statusMeta.antColor}>{statusMeta.label}</Tag>
                  <Tag color={priorityMeta.color}>{priorityMeta.label}</Tag>
                </Space>
                <div style={{ marginTop: 8 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {ticket.organizationName}
                  </Text>
                </div>
              </div>
            </Flex>
            <Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 12 }}>
              Created {new Date(ticket.createdAt).toLocaleString()}
              {ticket.closedAt
                ? ` · Closed ${new Date(ticket.closedAt).toLocaleString()}`
                : ""}
            </Text>
          </Card>

          {!ticket.verified && (
            <Card style={{ marginBottom: 16 }}>
              <Text>Verify your email to view the ticket conversation.</Text>
              {ticket.canVerify ? (
                <Button block type="primary" loading={sending} onClick={requestVerification} style={{ marginTop: 12 }}>
                  Email verification link
                </Button>
              ) : <div><Text type="secondary">No contact email is available. Contact your support team.</Text></div>}
              {notice && <div style={{ marginTop: 12 }}><Text type="success">{notice}</Text></div>}
              {errorMsg && <div><Text type="danger">{errorMsg}</Text></div>}
            </Card>
          )}
          {ticket.verified && <>
          <Card
            title={
              <Space>
                <MessageOutlined />
                <span>Conversation</span>
              </Space>
            }
            style={{ marginBottom: 16, borderRadius: 14 }}
          >
            <div
              style={{
                maxWidth: 680,
                marginRight: "auto",
                padding: 14,
                background: "#f5f6f8",
                borderRadius: 12,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
            >
              <Flex justify="space-between" wrap="wrap" gap={8}>
                <Text strong>Your request</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {new Date(ticket.createdAt).toLocaleString()}
                </Text>
              </Flex>
              <Text style={{ display: "block", marginTop: 8, whiteSpace: "pre-wrap" }}>
                {ticket.description}
              </Text>
            </div>

            {(ticket.comments ?? []).map((comment) => (
              <div
                key={`${comment.createdAt}-${comment.authorName}-${comment.body}`}
                style={{
                  maxWidth: 680,
                  marginTop: 12,
                  marginLeft: "auto",
                  padding: 14,
                  background: `${BRAND}0d`,
                  border: `1px solid ${BRAND}20`,
                  borderRadius: 12,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                <Flex justify="space-between" wrap="wrap" gap={8}>
                  <Text strong>{comment.authorName || "Support team"}</Text>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {new Date(comment.createdAt).toLocaleString()}
                  </Text>
                </Flex>
                <Text style={{ display: "block", marginTop: 8, whiteSpace: "pre-wrap" }}>
                  {comment.body}
                </Text>
              </div>
            ))}

            {(ticket.comments ?? []).length === 0 && (
              <Text type="secondary" style={{ display: "block", marginTop: 12 }}>
                No support replies yet.
              </Text>
            )}
          </Card>

          <Card title="Activity" style={{ borderRadius: 14 }}>
            {(ticket.timeline ?? []).length === 0 ? (
              <Text type="secondary">No activity yet.</Text>
            ) : (
              <Timeline
                items={(ticket.timeline ?? []).map((h) => ({
                  children: (
                    <div>
                      <Text strong>
                        {(h.toStatus || "").replaceAll("_", " ")}
                      </Text>
                      <div>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {new Date(h.createdAt).toLocaleString()}
                          {h.fromStatus
                            ? ` · from ${(h.fromStatus || "").replaceAll("_", " ")}`
                            : ""}
                        </Text>
                      </div>
                    </div>
                  ),
                }))}
              />
            )}
          </Card>
          </>}
        </>
      )}
    </TrackShell>
  );
}
