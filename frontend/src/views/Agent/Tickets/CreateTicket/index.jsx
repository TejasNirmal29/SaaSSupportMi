// src/views/agent/tickets/CreateTicket.jsx
import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Form, Input, Select, Button, Row, Col, Alert } from "antd";
import { useNavigate } from "react-router-dom";
import { PhoneOutlined, EnvironmentOutlined } from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import TicketCreateLayout from "@components/TicketCreateLayout";
import VendorRequestSource from "@components/VendorRequestSource";
import { useNotifier } from "@components/NotificationProvider";
import CustomerSearchSelect from "@components/CustomerSearchSelect";
import TicketCategorySelect from "@components/TicketCategorySelect";
import { useCreateTicketMutation, useAssignExistingVendorMutation } from "@redux/api/ticketApi";
import { useGetTicketSettingsQuery } from "@redux/api/helpdeskApi";
import { useGetVendorsQuery } from "@redux/api/vendorApi";
import Services from "@services";
import {
  TICKET_SOURCE_OPTIONS,
  PRIORITY_FILTER_OPTIONS,
} from "@constants/tickets";
import Helpers from "@helpers/common";
import { hasPermission, P } from "@helpers/permissions";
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

const HR = () => (
  <div style={{ height: 1, background: "#f3f4f6", margin: "24px 0" }} />
);

// ── Main component ────────────────────────────────────────────────────────────
export default function EmployeeCreateTicket() {
  const navigate = useNavigate();
  const notify = useNotifier();
  const [form] = Form.useForm();

  const channel = Form.useWatch("channel", form) ?? "INTERNAL";
  const [ticketType, setTicketType] = useState("INTERNAL");
  const [requestSource, setRequestSource] = useState("new");
  const usingExisting = ticketType === "VENDOR" && requestSource === "existing";
  const submitLock = useRef(false);
  const createRequestKey = useRef(null);
  const { data: ticketSettings } = useGetTicketSettingsQuery();
  const customerTicketsEnabled = ticketSettings?.ticketRules?.customerEnabled !== false;
  const user = useSelector((state) => state.auth?.user ?? state.AUTH?.user);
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
  const selectedVendor = vendors.find((vendor) => vendor.id === selectedVendorId);
  const vendorEmails = selectedVendor
    ? [selectedVendor.email, ...(selectedVendor.additionalEmails || [])]
    : [];
  const [departmentOptions, setDepartmentOptions] = useState([]);
  const [branchOptions, setBranchOptions] = useState([]);
  const { createBranchId } = useBranch();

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
    if ((ticketType === "CUSTOMER" && !customerTicketsEnabled) || (ticketType === "VENDOR" && !vendorTicketsEnabled)) {
      setTicketType("INTERNAL");
      form.setFieldsValue({ channel: "INTERNAL", customerId: undefined, categoryId: undefined, vendorId: undefined, vendorRecipientEmails: undefined, source: "INTERNAL" });
      setSelectedVendorId(null);
    }
  }, [customerTicketsEnabled, vendorTicketsEnabled, ticketType, form]);

  const handleTicketTypeChange = (value) => {
    setRequestSource("new");
    form.setFieldValue("existingTicketId", undefined);
    setTicketType(value);
    const nextChannel = value === "CUSTOMER" ? "EXTERNAL" : "INTERNAL";
    form.setFieldValue("channel", nextChannel);
    if (nextChannel === "INTERNAL") {
      form.setFieldValue("customerId", undefined);
      form.setFieldValue("categoryId", undefined);
      form.setFieldValue("source", "INTERNAL");
      if (value !== "VENDOR") {
        form.setFieldValue("vendorId", undefined);
        form.setFieldValue("vendorRecipientEmails", undefined);
        form.setFieldValue("vendorInstructions", undefined);
      }
    } else {
      form.setFieldValue("vendorId", undefined);
      form.setFieldValue("vendorRecipientEmails", undefined);
      form.setFieldValue("source", "WEB");
    }
    if (value !== "VENDOR") setSelectedVendorId(null);
  };

  const onFinish = async (values) => {
    if (submitLock.current) return;
    submitLock.current = true;
    try {
      if (usingExisting) {
        await assignExisting({ id: values.existingTicketId, vendorId: values.vendorId,
          recipientEmails: values.vendorRecipientEmails, instructions: values.vendorInstructions || undefined }).unwrap();
        notify("success", { message: "Vendor request submitted" });
        navigate(`/agent/tickets/${values.existingTicketId}`);
        return;
      }
      createRequestKey.current ??= window.crypto.randomUUID();
      const created = await createTicket({
        createRequestKey: createRequestKey.current,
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
        ...(ticketType === "VENDOR" ? {
          vendorAssignment: {
            vendorId: values.vendorId,
            recipientEmails: values.vendorRecipientEmails || [],
            instructions: values.vendorInstructions || undefined,
          },
        } : {}),
        serviceLocation: values.serviceLocation || undefined,
        secondaryPhone: values.secondaryPhone || undefined,
        technicianIds: user?.id ? [user.id] : undefined,
      }).unwrap();
      notify("success", {
        message: "Ticket raised successfully",
        description: "Redirecting to My Calls...",
      });
      navigate(created?.id ? `/agent/tickets/${created.id}` : "/agent/tickets");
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
        title="Raise Ticket"
        subtitle="Log a new service request"
        backPath="/agent/home"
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
                <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Vendor ticket" description="Assign this ticket to an external vendor. If Branch Head approval is enabled, the request will be sent for approval first." />
                <VendorRequestSource source={requestSource} onChange={source => {
                  setRequestSource(source); form.setFieldValue("existingTicketId", undefined);
                }} />
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="vendorId" label="External Vendor" rules={[{ required: true, message: "Select a vendor" }]}>
                      <Select showSearch optionFilterProp="label" placeholder="Select vendor" onChange={(value) => {
                        setSelectedVendorId(value);
                        const vendor = vendors.find((item) => item.id === value);
                        if (vendor) form.setFieldValue("vendorRecipientEmails", [vendor.email]);
                      }} options={vendors.map((vendor) => ({ value: vendor.id, label: `${vendor.name} (${vendor.code})` }))} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="vendorRecipientEmails" label="Authorized Vendor Recipients" rules={[{ required: true, message: "Select at least one recipient" }]}>
                      <Select mode="multiple" showSearch optionFilterProp="label" placeholder="Select authorized emails" options={vendorEmails.map((email) => ({ value: email, label: email }))} />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="vendorInstructions" label="Vendor Instructions"><TextArea rows={2} maxLength={2000} placeholder="Special instructions for the external vendor..." /></Form.Item>
              </>
            )}

            {channel === "EXTERNAL" && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="Customer ticket"
                description="Link a customer account. Company details will show on the ticket."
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
                    style={{ borderRadius: 8 }}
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
                    rows={4}
                    placeholder="What exactly is the problem?"
                    maxLength={5000}
                    showCount
                    style={{ borderRadius: 8 }}
                  />
                </Form.Item>
              </Col>
            </Row>

            {channel === "EXTERNAL" && (
              <>
                <SectionLabel>Customer</SectionLabel>
                <Form.Item
                  name="customerId"
                  label="Select Customer"
                  rules={[
                    {
                      required: true,
                      message: "Customer is required for external tickets",
                    },
                  ]}
                >
                  <CustomerSearchSelect
                    onSelect={(id, customer) => {
                      form.setFieldValue(
                        "serviceLocation",
                        customer?.city || "",
                      );
                    }}
                  />
                </Form.Item>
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
              <Col xs={24} md={12}>
                <Form.Item name="priority" label="Priority">
                  <Select size="large" options={PRIORITY_FILTER_OPTIONS} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="source" label="Source">
                  <Select size="large" options={TICKET_SOURCE_OPTIONS} />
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
                        placeholder="City / address"
                        style={{ borderRadius: 8 }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="secondaryPhone"
                      label="On-Site Phone"
                      rules={[
                        { pattern: /^[6-9]\d{9}$/, message: "Invalid number" },
                      ]}
                    >
                      <Input
                        size="large"
                        prefix={<PhoneOutlined style={{ color: "#9ca3af" }} />}
                        placeholder="Alternate contact"
                        maxLength={10}
                        style={{ borderRadius: 8 }}
                      />
                    </Form.Item>
                  </Col>
                </>
              )}
              
            </Row>

            </>}
            {/* Actions */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 12,
                marginTop: 28,
                borderTop: "1px solid #f3f4f6",
                paddingTop: 20,
              }}
            >
              <Button
                size="large"
                onClick={() => navigate(-1)}
                style={{ borderRadius: 8 }}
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
                  borderRadius: 8,
                  padding: "0 32px",
                  fontWeight: 600,
                }}
              >
                {usingExisting ? "Assign to Vendor" : "Submit Ticket"}
              </Button>
            </div>
          </div>
        </Form>
        </TicketCreateLayout>
      </PageShell>
    </AppLayout>
  );
}
