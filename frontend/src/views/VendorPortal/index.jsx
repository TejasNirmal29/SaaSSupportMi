import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Alert, Button, Card, Empty, Input, Pagination, Result, Select, Space, Spin, Statistic, Tag, Typography } from "antd";
import { ArrowLeftOutlined, LogoutOutlined, SearchOutlined } from "@ant-design/icons";
import TrackShell from "../../components/TrackShell";

const API_ROOT = String(import.meta.env.VITE_BASE_URL || "/api/v1").replace(/\/+$/, "");
const api = axios.create({ baseURL: `${API_ROOT}/external-tickets`, withCredentials: true });
const { Title, Text, Paragraph } = Typography;

const statusColor = {
  ASSIGNED: "blue",
  ACCEPTED: "cyan",
  IN_PROGRESS: "processing",
  PARTIALLY_COMPLETED: "gold",
  ON_HOLD: "orange",
  COMPLETED_PENDING_CLOSURE: "purple",
};

const statusLabel = (value) => String(value || "ASSIGNED").replaceAll("_", " ").toLowerCase()
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function VendorPortalPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [portal, setPortal] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/portal/tickets", {
        params: { page, limit: 20, search: debouncedQuery, workStatus: status },
      });
      setPortal(response.data?.data || null);
    } catch (err) {
      if (err.response?.status === 401) setPortal(null);
      else setError(err.response?.data?.message || "Unable to load your vendor work right now.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, status]);

  useEffect(() => { loadPortal(); }, [loadPortal]);

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedQuery(query.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const tickets = portal?.tickets || [];

  const openTicket = async (ticketId) => {
    setBusy(true);
    try {
      await api.post("/portal/open", { ticketId });
      navigate("/external-ticket/access");
    } catch (err) {
      setError(err.response?.data?.message || "This ticket is no longer available.");
      await loadPortal();
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await api.post("/portal/logout");
    } catch { /* An expired session is already unusable. */ }
    setPortal(null);
    setBusy(false);
  };

  if (loading) {
    return <TrackShell><Card style={{ textAlign: "center", padding: 40 }}><Spin size="large" /><Paragraph style={{ marginTop: 16 }}>Loading your vendor portal…</Paragraph></Card></TrackShell>;
  }

  if (!portal) {
    return (
      <TrackShell>
        <Card>
          <Result
            status="info"
            title="Vendor portal sign-in required"
            subTitle="Open the secure ticket link sent to your registered vendor email and complete email verification. You can then return here to see your assigned tickets."
            extra={<Button type="primary" onClick={() => navigate("/")}>Back to Support MI</Button>}
          />
        </Card>
      </TrackShell>
    );
  }

  return (
    <TrackShell actions={<Space wrap>
      <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/external-ticket/access")}>Current ticket</Button>
      <Button icon={<LogoutOutlined />} loading={busy} onClick={logout}>Sign out</Button>
    </Space>}>
      <Space direction="vertical" size="large" style={{ display: "flex" }}>
        <div>
          <Text type="secondary">{portal.email}</Text>
          <Title level={2} style={{ margin: "4px 0" }}>{portal.vendorName} Portal</Title>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>Review assigned service tickets, update work, and communicate with the branch team.</Paragraph>
        </div>

        {error && <Alert type="error" showIcon message={error} closable onClose={() => setError("")} />}

        <Card>
          <Statistic title="Active assigned tickets" value={portal.total ?? portal.tickets.length} />
        </Card>

        <Card title="Assigned tickets">
          <Space wrap style={{ width: "100%", marginBottom: 16 }}>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search ticket, subject, or branch"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              style={{ width: 320, maxWidth: "100%" }}
            />
            <Select
              value={status}
              onChange={(value) => { setStatus(value); setPage(1); }}
              style={{ width: 220 }}
              options={[{ value: "ALL", label: "All work statuses" }, ...Object.keys(statusColor).map((value) => ({ value, label: statusLabel(value) }))]}
            />
            <Button onClick={loadPortal}>Refresh</Button>
          </Space>

          {tickets.length === 0 ? <Empty description={portal.total ? "No tickets match these filters" : "No active tickets are assigned to this email"} /> : (
            <Space direction="vertical" size="middle" style={{ display: "flex" }}>
              {tickets.map((ticket) => (
                <Card key={ticket.id} size="small">
                  <Space align="start" wrap style={{ justifyContent: "space-between", width: "100%" }}>
                    <div style={{ minWidth: 220, flex: 1 }}>
                      <Space wrap>
                        <Tag color="purple">{ticket.ticketNo}</Tag>
                        <Tag color={statusColor[ticket.workStatus] || "default"}>{statusLabel(ticket.workStatus)}</Tag>
                        <Tag>{ticket.priority}</Tag>
                      </Space>
                      <Title level={5} style={{ margin: "10px 0 4px" }}>{ticket.subject}</Title>
                      <Text type="secondary">{ticket.branch?.name}{ticket.branch?.code ? ` (${ticket.branch.code})` : ""}</Text>
                      <div><Text type="secondary">Due: {ticket.slaDueAt ? new Date(ticket.slaDueAt).toLocaleString() : "Not specified"}</Text></div>
                      {ticket.pendingClosureValidation && <div style={{ marginTop: 8 }}><Tag color="processing">Completion awaiting approval</Tag></div>}
                    </div>
                    <Button type="primary" loading={busy} onClick={() => openTicket(ticket.id)}>Open ticket</Button>
                  </Space>
                </Card>
              ))}
            </Space>
          )}
          {(portal.total ?? 0) > 20 && (
            <Pagination
              style={{ marginTop: 20, textAlign: "right" }}
              current={page}
              pageSize={20}
              total={portal.total}
              showSizeChanger={false}
              onChange={setPage}
            />
          )}
        </Card>
      </Space>
    </TrackShell>
  );
}
