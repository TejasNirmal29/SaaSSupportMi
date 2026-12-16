// src/views/SuperAdmin/Tickets/CreateTicket.jsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Form, Input, Select, Button, Row, Col, Alert } from "antd";
import { useNavigate } from "react-router-dom";
import {
  PhoneOutlined,
  MailOutlined,
  UserOutlined,
  EnvironmentOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import TicketCreateLayout from "@components/TicketCreateLayout";
import VendorRequestSource from "@components/VendorRequestSource";
import { useNotifier } from "@components/NotificationProvider";
import CustomerSearchSelect from "@components/CustomerSearchSelect";
import CustomerQuickCreateModal from "@components/CustomerQuickCreateModal";
import TicketCategorySelect from "@components/TicketCategorySelect";
import { useCreateTicketMutation, useAssignExistingVendorMutation } from "@redux/api/ticketApi";
import { useGetTicketSettingsQuery } from "@redux/api/helpdeskApi";
import { useGetVendorsQuery } from "@redux/api/vendorApi";
import { useGetAgentOptionsQuery } from "@redux/api/agentApi";
import Services from "@services";
import {
  TICKET_SOURCE_OPTIONS,
  PRIORITY_FILTER_OPTIONS,
} from "@constants/tickets";
import Helpers from "@helpers/common";
import { hasPermission, P } from "@helpers/permissions";
import { useSelector } from "react-redux";
import { useBranch } from "@contexts/BranchContext";

const { TextArea } = Input;
const BRAND = "#701a40";

// ── Tiny components ───────────────────────────────────────────────────────────
const SectionLabel = ({ children }) => (
  <p
    style={{
      fontSize: 11,
      fontWeight: 700,
      letterSpacing: "0.05em",
      textTransform: "uppercase",
      color: "#9ca3af",
      margin: "0 0 14px 0",
    }}
  >
    {children}
  </p>
);

const InfoChip = ({ icon, label, value }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      padding: "10px 14px",
      background: "#f9fafb",
      border: "1px solid #e5e7eb",
      borderRadius: 12,
    }}
  >
    <span style={{ color: "#9ca3af", fontSize: 14 }}>{icon}</span>
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: 10,
          color: "#9ca3af",
          fontWeight: 600,
          lineHeight: 1,
          marginBottom: 2,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 13,
          color: value ? "#111827" : "#d1d5db",
          fontWeight: 500,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {value || "—"}
      </div>
    </div>
  </div>
);

const HR = () => (
  <div style={{ height: 1, background: "#f3f4f6", margin: "24px 0" }} />
);

// ── Main component ────────────────────────────────────────────────────────────
export default function AdminCreateTicket() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();
  const createRequestKeyRef = useRef(null);

  const channel = Form.useWatch("channel", form) ?? "INTERNAL";
  const [ticketType, setTicketType] = useState("INTERNAL");
  const [requestSource, setRequestSource] = useState("new");
  const usingExisting = ticketType === "VENDOR" && requestSource === "existing";
  const submitLock = useRef(false);
  const user = useSelector((state) => state.auth?.user);
  const { data: ticketSettings } = useGetTicketSettingsQuery();
  const customerTicketsEnabled = ticketSettings?.ticketRules?.customerEnabled !== false;
  const vendorTicketsEnabled = ticketSettings?.externalVendor?.enabled === true && hasPermission(user, P.TICKETS_ASSIGN_VENDOR);
  const ticketTypeOptions = [
    { label: "Internal Ticket", value: "INTERNAL" },
    ...(vendorTicketsEnabled ? [{ label: "Vendor Ticket", value: "VENDOR" }] : []),
    ...(customerTicketsEnabled ? [{ label: "Customer Ticket", value: "CUSTOMER" }] : []),
  ];
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  const { data: vendorsRes } = useGetVendorsQuery(
    { isActive: "true" },
    { skip: ticketType !== "VENDOR" },
  );
  const vendors = vendorsRes?.data || [];
  const selectedVendor = vendors.find((v) => v.id === selectedVendorId);
  const vendorEmails = selectedVendor
    ? [selectedVendor.email, ...(selectedVendor.additionalEmails || [])]
    : [];
  const selectedBranchId = Form.useWatch("branchId", form);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [departmentOptions, setDepartmentOptions] = useState([]);
  const [branchOptions, setBranchOptions] = useState([]);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const { createBranchId } = useBranch();

  // ── API ──────────────────────────────────────────────────────────────────────
  const { currentData: techRes } = useGetAgentOptionsQuery(
    selectedBranchId ? { branchId: selectedBranchId } : undefined,
    { skip: !selectedBranchId },
  );
  const [createTicket, { isLoading: isSubmitting }] = useCreateTicketMutation();
  const [assignExisting, { isLoading: isAssigning }] = useAssignExistingVendorMutation();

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

  useEffect(() => {
    if (!createBranchId) return;
    const current = form.getFieldValue("branchId");
    if (!current) {
      form.setFieldsValue({ branchId: createBranchId });
    }
  }, [createBranchId, form]);

  useEffect(() => {
    form.setFieldValue("technicianIds", []);
  }, [form, selectedBranchId]);

  useEffect(() => {
    if ((ticketType === "CUSTOMER" && !customerTicketsEnabled) || (ticketType === "VENDOR" && !vendorTicketsEnabled)) {
      setTicketType("INTERNAL");
      form.setFieldsValue({ channel: "INTERNAL", source: "INTERNAL", customerId: undefined, vendorId: undefined, vendorRecipientEmails: undefined });
      setSelectedCustomer(null);
      setSelectedVendorId(null);
    }
  }, [customerTicketsEnabled, vendorTicketsEnabled, ticketType, form]);

  const techOptions = useMemo(
    () =>
      (techRes?.data ?? []).map((t) => ({ label: t.fullName, value: t.id })),
    [techRes],
  );

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleTicketTypeChange = (val) => {
    setRequestSource("new");
    form.setFieldValue("existingTicketId", undefined);
    setTicketType(val);
    if (val === "CUSTOMER") {
      form.setFieldValue("channel", "EXTERNAL");
      handleChannelChange("EXTERNAL");
    } else {
      form.setFieldValue("channel", "INTERNAL");
      handleChannelChange("INTERNAL");
    }
  };

  const handleChannelChange = (val) => {
    if (val === "INTERNAL") {
      form.setFieldValue("customerId", undefined);
      form.setFieldValue("categoryId", undefined);
      form.setFieldValue("source", "INTERNAL");
      setSelectedCustomer(null);
    } else {
      form.setFieldValue("source", "WEB");
    }
  };

  const onFinish = async (values) => {
    if (submitLock.current) return;
    submitLock.current = true;
    try {
      if (usingExisting) {
        await assignExisting({ id: values.existingTicketId, vendorId: values.vendorId,
          recipientEmails: values.vendorRecipientEmails, instructions: values.vendorInstructions || undefined }).unwrap();
        notify("success", { message: "Vendor request submitted" });
        navigate(`/super-admin/tickets/${values.existingTicketId}`);
        return;
      }
      createRequestKeyRef.current ??= window.crypto.randomUUID();
      const created = await createTicket({
        createRequestKey: createRequestKeyRef.current,
        channel: values.channel,
        subject: values.subject.trim(),
        description: values.description.trim(),
        categoryId:
          values.channel === "EXTERNAL" ? values.categoryId || undefined : undefined,
        departmentId: values.departmentId || undefined,
        branchId: values.branchId || undefined,
        priority: values.priority,
        source: values.source || undefined,
        ...(values.channel === "EXTERNAL" && values.customerId
          ? { customerId: values.customerId }
          : {}),
        ...(values.technicianIds?.length
          ? { technicianIds: values.technicianIds }
          : {}),
        ...(ticketType === "VENDOR" ? {
          vendorAssignment: {
            vendorId: values.vendorId,
            recipientEmails: values.vendorRecipientEmails || [],
            instructions: values.vendorInstructions || undefined,
          },
        } : {}),
        serviceLocation: values.serviceLocation || undefined,
        secondaryPhone: values.secondaryPhone || undefined,
      }).unwrap();
      notify("success", {
        message: "Ticket created successfully",
        description: "You will be notified when an agent is assigned.",
      });
      navigate(created?.id ? `/super-admin/tickets/${created.id}` : "/super-admin/tickets");
    } catch (err) {
      notify("error", {
        message: "Failed to create ticket",
        description: Helpers.errorHandler(err),
      });
    } finally {
      submitLock.current = false;
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <AppLayout>
      <PageShell
        bounded
        title="Create Ticket"
        subtitle="Fill in the details to raise a new service ticket"
        backPath="/super-admin/home"
      >
        <TicketCreateLayout options={ticketTypeOptions} value={ticketType} onChange={handleTicketTypeChange}>
        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={{
            channel: "INTERNAL",
            priority: "MEDIUM",
            source: "INTERNAL",
          }}
        >
          <div className="ticket-create-form">
            <Form.Item name="channel" hidden><Input /></Form.Item>

            {ticketType === "VENDOR" && (
              <>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="Vendor ticket"
                  description="Assign directly to an external vendor. If Branch Head approval is enabled, an approval request will be sent first."
                />
                <VendorRequestSource source={requestSource} onChange={source => {
                  setRequestSource(source); form.setFieldValue("existingTicketId", undefined);
                }} />
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="vendorId" label="External Vendor" rules={[{ required: true, message: "Select a vendor" }]}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        filterOption={(input, option) =>
                          String(option?.label ?? "").toLowerCase().includes(input.trim().toLowerCase())
                        }
                        placeholder="Select vendor"
                        onChange={(val) => {
                          setSelectedVendorId(val);
                          const v = vendors.find((x) => x.id === val);
                          if (v) form.setFieldValue("vendorRecipientEmails", [v.email]);
                        }}
                        options={vendors.map((v) => ({ value: v.id, label: `${v.name} (${v.code})` }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="vendorRecipientEmails" label="Authorized Vendor Recipients" rules={[{ required: true, message: "Select at least one recipient" }]}>
                      <Select
                        mode="multiple"
                        showSearch
                        optionFilterProp="label"
                        placeholder="Select authorized emails"
                        options={vendorEmails.map((e) => ({ value: e, label: e }))}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="vendorInstructions" label="Vendor Instructions">
                  <Input.TextArea rows={2} placeholder="Special instructions for the external vendor..." />
                </Form.Item>
              </>
            )}

            {channel === "EXTERNAL" && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="Customer ticket"
                description="Link a customer account. Contact and company details will show on the ticket."
              />
            )}

            {ticketType === "INTERNAL" && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="Internal request"
                description="Raised for staff. No customer is required; the requester will show on the ticket."
              />
            )}

            {!usingExisting && <>
            <HR />

            {/* 2 ── Details ──────────────────────────────────────────────────── */}
            <SectionLabel>Details</SectionLabel>
            <Row gutter={16}>
              <Col span={24}>
                <Form.Item
                  name="subject"
                  label="Subject"
                  rules={[
                    { required: true, message: "Required" },
                    { min: 3, message: "Min 3 characters" },
                    { max: 200, message: "Max 200 characters" },
                  ]}
                >
                  <Input
                    size="large"
                    placeholder="Brief summary of the request"
                    maxLength={200}
                    showCount
                    style={{ borderRadius: 10 }}
                  />
                </Form.Item>
              </Col>
              <Col span={24}>
                <Form.Item
                  name="description"
                  label="Description"
                  rules={[
                    { required: true, message: "Required" },
                    { min: 10, message: "Min 10 characters" },
                    { max: 5000, message: "Max 5000 characters" },
                  ]}
                >
                  <TextArea
                    rows={5}
                    placeholder="Full details for the assignee…"
                    maxLength={5000}
                    showCount
                    style={{ borderRadius: 10 }}
                  />
                </Form.Item>
              </Col>
            </Row>

            {channel === "EXTERNAL" && (
              <>
                <SectionLabel>Customer</SectionLabel>
                <Row gutter={8} align="top">
                  <Col flex="auto">
                    <Form.Item
                      name="customerId"
                      label="Search Customer"
                      rules={[
                        {
                          required: true,
                          message: "Customer is required for external tickets",
                        },
                      ]}
                    >
                      <CustomerSearchSelect
                        onSelect={(id, customer) => {
                          setSelectedCustomer(customer);
                          form.setFieldValue(
                            "serviceLocation",
                            customer?.city || "",
                          );
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col>
                    <Form.Item label=" ">
                      <Button
                        icon={<UserAddOutlined />}
                        onClick={() => setQuickCreateOpen(true)}
                        style={{ borderRadius: 10 }}
                      >
                        New Customer
                      </Button>
                    </Form.Item>
                  </Col>
                </Row>

                {selectedCustomer && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <InfoChip
                      icon={<UserOutlined />}
                      label="POC Name"
                      value={selectedCustomer.pocName}
                    />
                    <InfoChip
                      icon={<PhoneOutlined />}
                      label="Phone"
                      value={selectedCustomer.pocPhone}
                    />
                    <InfoChip
                      icon={<MailOutlined />}
                      label="Email"
                      value={selectedCustomer.pocEmail}
                    />
                    <InfoChip
                      icon={<EnvironmentOutlined />}
                      label="City"
                      value={selectedCustomer.city}
                    />
                    <InfoChip
                      icon={<span style={{ fontWeight: 600 }}>🏷️</span>}
                      label="Company Name"
                      value={selectedCustomer.companyName}
                    />
                  </div>
                )}

                <HR />
              </>
            )}

            {/* 3 ── Classification ───────────────────────────────────────────── */}
            <SectionLabel>Classification</SectionLabel>
            <Row gutter={16}>
              {channel === "EXTERNAL" && (
                <Col xs={24} md={12}>
                  <Form.Item name="categoryId" label="Category">
                    <TicketCategorySelect
                      size="large"
                      placeholder="Select category"
                    />
                  </Form.Item>
                </Col>
              )}
              <Col xs={24} md={12}>
                <Form.Item name="departmentId" label="Department">
                  <Select
                    size="large"
                    placeholder="Select department"
                    options={departmentOptions}
                    allowClear
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="branchId"
                  label="Branch"
                  extra="Prefilled from the header branch; change if needed"
                >
                  <Select
                    size="large"
                    placeholder="Select office / branch"
                    options={branchOptions}
                    allowClear
                    showSearch
                    optionFilterProp="label"
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="priority" label="Priority">
                  <Select size="large" options={PRIORITY_FILTER_OPTIONS} />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="source" label="Source">
                  <Select size="large" options={TICKET_SOURCE_OPTIONS} />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  name="technicianIds"
                  label="Assign User(s)"
                  extra="Only active users assigned to this branch are listed. To add someone, update their Branch Access under Agents."
                >
                  <Select
                    size="large"
                    showSearch
                    allowClear
                    mode="multiple"
                    optionFilterProp="label"
                    placeholder="Select one or more agents (optional)"
                    options={techOptions}
                  />
                </Form.Item>
              </Col>
              {channel === "EXTERNAL" && (
                <>
                  <Col xs={24} md={12}>
                    <Form.Item name="serviceLocation" label="Service Location">
                      <Input
                        size="large"
                        prefix={
                          <EnvironmentOutlined style={{ color: "#9ca3af" }} />
                        }
                        placeholder="City / Address"
                        style={{ borderRadius: 10 }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="secondaryPhone"
                      label="Alternate Contact Number (On Site)"
                      rules={[
                        {
                          pattern: /^[6-9]\d{9}$/,
                          message: "Invalid 10-digit number",
                        },
                      ]}
                    >
                      <Input
                        size="large"
                        prefix={<PhoneOutlined style={{ color: "#9ca3af" }} />}
                        placeholder="Alternate contact"
                        maxLength={10}
                        style={{ borderRadius: 10 }}
                      />
                    </Form.Item>
                  </Col>
                </>
              )}
            </Row>

            </>}
            {/* Actions */}
            <div
              style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}
            >
              <Button
                size="large"
                onClick={() => navigate(-1)}
                style={{ borderRadius: 10, height: 46 }}
              >
                Cancel
              </Button>
              <Button
                type="primary"
                size="large"
                htmlType="submit"
                loading={isSubmitting || isAssigning}
                style={{
                  background: BRAND,
                  borderColor: BRAND,
                  borderRadius: 10,
                  height: 46,
                  padding: "0 36px",
                  fontWeight: 600,
                }}
              >
                {usingExisting ? "Assign to Vendor" : "Create Ticket"}
              </Button>
            </div>
          </div>
        </Form>
        </TicketCreateLayout>

        <CustomerQuickCreateModal
          open={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          onCreated={(id, customer) => {
            form.setFieldValue("customerId", id);
            setSelectedCustomer(customer);
            form.setFieldValue("serviceLocation", customer?.city || "");
          }}
        />
      </PageShell>
    </AppLayout>
  );
}
