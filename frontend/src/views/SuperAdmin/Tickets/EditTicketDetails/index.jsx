// src/views/SuperAdmin/Tickets/EditTicket.jsx
import { useEffect, useState } from "react";
import {
  Form,
  Input,
  Select,
  Button,
  Row,
  Col,
  Typography,
  Spin,
  Result,
} from "antd";
import { useNavigate, useParams } from "react-router-dom";
import { SaveOutlined, EnvironmentOutlined, PhoneOutlined } from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useNotifier } from "@components/NotificationProvider";
import {
  useGetTicketQuery,
  useUpdateTicketMutation,
} from "@redux/api/ticketApi";
import TicketCategorySelect from "@components/TicketCategorySelect";
import Services from "@services";
import { PRIORITY_FILTER_OPTIONS } from "@constants/tickets";
import Helpers from "@helpers/common";

const { Text } = Typography;
const { TextArea } = Input;
const BRAND = "#701a40";

// ── Main component ────────────────────────────────────────────────────────────
export default function AdminEditTicket() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();

  const [departmentOptions, setDepartmentOptions] = useState([]);
  const [branchOptions, setBranchOptions] = useState([]);

  // ── API ──────────────────────────────────────────────────────────────────────
  const { data: ticket, isLoading, isError } = useGetTicketQuery(id);
  const [updateTicket, { isLoading: isSaving }] = useUpdateTicketMutation();

  useEffect(() => {
    let active = true;
    Promise.all([
      Services.listDepartments({ page: 1, limit: 100 }),
      Services.getMyBranches(),
    ])
      .then(([deptRes, myBranchesRes]) => {
        if (!active) return;
        setDepartmentOptions(
          (deptRes?.data?.data ?? []).map((d) => ({ label: d.name, value: d.id })),
        );
        const mine = myBranchesRes?.data?.branches ?? myBranchesRes?.branches ?? [];
        setBranchOptions(
          mine.map((b) => ({
            label: b.code ? `${b.name} (${b.code})` : b.name,
            value: b.id,
          })),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // ── Populate form once ticket loads ──────────────────────────────────────────
  useEffect(() => {
    if (!ticket) return;
    form.setFieldsValue({
      priority: ticket.priority,
      subject: ticket.subject,
      description: ticket.description,
      categoryId: ticket.categoryId,
      departmentId: ticket.departmentId,
      branchId: ticket.branchId,
      serviceLocation: ticket.serviceLocation,
      secondaryPhone: ticket.secondaryPhone,
    });
    // Keep current branch selectable even if it was deactivated
    if (ticket.branch?.id) {
      setBranchOptions((prev) => {
        if (prev.some((o) => o.value === ticket.branch.id)) return prev;
        const label = ticket.branch.code
          ? `${ticket.branch.name} (${ticket.branch.code})`
          : ticket.branch.name;
        return [...prev, { value: ticket.branch.id, label }];
      });
    }
  }, [ticket, form]);

  // ── Guard: loading / error ────────────────────────────────────────────────────
  if (isLoading) return <Spin fullscreen />;
  if (isError || !ticket) {
    return (
      <AppLayout>
        <Result
          status="404"
          title="Ticket not found"
          extra={
            <Button onClick={() => navigate("/super-admin/tickets")}>
              Go back
            </Button>
          }
        />
      </AppLayout>
    );
  }

  if (ticket.status === "CLOSED") {
    return (
      <AppLayout>
        <PageShell title="Edit Ticket" backPath="/super-admin/tickets">
          <Result
            status="warning"
            title="Ticket is closed"
            subTitle="Closed tickets cannot be edited."
            extra={
              <Button onClick={() => navigate(`/super-admin/tickets/${id}`)}>
                View Ticket
              </Button>
            }
          />
        </PageShell>
      </AppLayout>
    );
  }

  // ── Submit ────────────────────────────────────────────────────────────────────
  const onFinish = async (values) => {
    try {
      const cleaned = Object.fromEntries(
        Object.entries(values).filter(
          ([_, v]) => v !== undefined && v !== null && v !== "",
        ),
      );

      await updateTicket({
        id,
        ...cleaned,
      }).unwrap();

      notify("success", {
        message: "Ticket updated successfully",
        description: "Changes have been saved.",
      });

      navigate(`/super-admin/tickets/${id}`);
    } catch (err) {
      notify("error", {
        message: "Update failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <AppLayout>
      <PageShell
        title={`Edit Ticket — ${ticket.ticketNo}`}
        subtitle="Update ticket details, category, or priority"
        backPath={`/super-admin/tickets/${id}`}
      >
        <Form form={form} layout="vertical" onFinish={onFinish} size="large">
          <div
            style={{
              background: "#fff",
              borderRadius: 14,
              border: "1px solid #e5e7eb",
              padding: 28,
            }}
          >
            <Row gutter={16}>
              {/* Subject */}
              <Col span={24}>
                <Form.Item
                  name="subject"
                  label={<Text strong>Subject</Text>}
                  rules={[
                    { required: true, message: "Required" },
                    { min: 3, message: "Min 3 characters" },
                    { max: 200, message: "Max 200 characters" },
                  ]}
                >
                  <Input maxLength={200} showCount />
                </Form.Item>
              </Col>

              {/* Priority */}
              <Col xs={24} md={12}>
                <Form.Item name="priority" label={<Text strong>Priority</Text>}>
                  <Select options={PRIORITY_FILTER_OPTIONS} />
                </Form.Item>
              </Col>

              {/* Category */}
              <Col xs={24} md={12}>
                <Form.Item name="categoryId" label={<Text strong>Category</Text>}>
                  <TicketCategorySelect placeholder="Select category" />
                </Form.Item>
              </Col>

              {/* Department */}
              <Col xs={24} md={12}>
                <Form.Item
                  name="departmentId"
                  label={<Text strong>Department</Text>}
                >
                  <Select
                    placeholder="Select department"
                    options={departmentOptions}
                    allowClear
                  />
                </Form.Item>
              </Col>

              {/* Branch */}
              <Col xs={24} md={12}>
                <Form.Item
                  name="branchId"
                  label={<Text strong>Branch</Text>}
                  extra="Office this ticket belongs to"
                >
                  <Select
                    placeholder="Select office / branch"
                    options={branchOptions}
                    allowClear
                    showSearch
                    optionFilterProp="label"
                  />
                </Form.Item>
              </Col>

              {/* Service Location */}
              <Col xs={24} md={12}>
                <Form.Item
                  name="serviceLocation"
                  label={<Text strong>Service Location</Text>}
                >
                  <Input
                    prefix={<EnvironmentOutlined style={{ color: "#9ca3af" }} />}
                    placeholder="City / address"
                  />
                </Form.Item>
              </Col>

              {/* Secondary Phone */}
              <Col xs={24} md={12}>
                <Form.Item
                  name="secondaryPhone"
                  label={<Text strong>On-Site Phone</Text>}
                  rules={[
                    { pattern: /^[6-9]\d{9}$/, message: "Invalid number" },
                  ]}
                >
                  <Input
                    prefix={<PhoneOutlined style={{ color: "#9ca3af" }} />}
                    placeholder="10-digit mobile"
                    maxLength={10}
                  />
                </Form.Item>
              </Col>

              {/* Description */}
              <Col span={24}>
                <Form.Item
                  name="description"
                  label={<Text strong>Description</Text>}
                  rules={[
                    { required: true, message: "Required" },
                    { min: 10, message: "Min 10 characters" },
                    { max: 5000, message: "Max 5000 characters" },
                  ]}
                >
                  <TextArea
                    rows={4}
                    maxLength={5000}
                    showCount
                    placeholder="Additional details…"
                  />
                </Form.Item>
              </Col>
            </Row>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 20,
                borderTop: "1px solid #f3f4f6",
                paddingTop: 20,
              }}
            >
              <Button onClick={() => navigate(`/super-admin/tickets/${id}`)}>
                Cancel
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={isSaving}
                icon={<SaveOutlined />}
                style={{ background: BRAND, borderColor: BRAND, minWidth: 140 }}
              >
                Save Changes
              </Button>
            </div>
          </div>
        </Form>
      </PageShell>
    </AppLayout>
  );
}
