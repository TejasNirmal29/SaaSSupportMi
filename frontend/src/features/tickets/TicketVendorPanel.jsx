import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  MailOutlined,
  RedoOutlined,
  ShopOutlined,
  StopOutlined,
} from "@ant-design/icons";
import {
  useGetVendorsQuery,
  useGetTicketVendorDetailsQuery,
  useAssignTicketToVendorMutation,
  useApproveVendorRequestMutation,
  useRevokeVendorAccessMutation,
  useReviewVendorCompletionMutation,
  useResendVendorLinkMutation,
  useCopyVendorLinkMutation,
  useReopenTicketMutation,
  useConvertTicketMutation,
} from "../../redux/api/vendorApi";
import { message } from "@components/NotificationProvider";
import { useSelector } from "react-redux";
import { hasPermission, P } from "@helpers/permissions";

const { Text, Paragraph } = Typography;
const { TextArea } = Input;

export default function TicketVendorPanel({ ticket, onRefresh }) {
  const user = useSelector((state) => state.auth?.user ?? state.AUTH?.user);
  const canAssign = hasPermission(user, P.TICKETS_ASSIGN_VENDOR);
  const canApprove = hasPermission(user, P.TICKETS_APPROVE_VENDOR);
  const canConvert = hasPermission(user, P.TICKETS_UPDATE);
  const canReopen = hasPermission(user, P.TICKETS_REOPEN);
  const [assignOpen, setAssignOpen] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  const [form] = Form.useForm();

  const { data: detailsRes, refetch } = useGetTicketVendorDetailsQuery(ticket?.id, {
    skip: !ticket?.id,
  });
  const details = detailsRes?.data;
  const evEnabled = details?.externalVendorSettings?.enabled === true;

  const { data: vendorsRes } = useGetVendorsQuery(
    { isActive: "true" },
    { skip: !assignOpen },
  );
  const vendors = vendorsRes?.data || [];
  const selectedVendor = vendors.find((v) => v.id === selectedVendorId);
  const vendorEmails = selectedVendor
    ? [selectedVendor.email, ...(selectedVendor.additionalEmails || [])]
    : [];

  const [assignVendor, { isLoading: assigning }] = useAssignTicketToVendorMutation();
  const [approveRequest, { isLoading: approving }] = useApproveVendorRequestMutation();
  const [revokeAccess, { isLoading: revoking }] = useRevokeVendorAccessMutation();
  const [reviewCompletion, { isLoading: reviewing }] = useReviewVendorCompletionMutation();
  const [resendLink, { isLoading: resending }] = useResendVendorLinkMutation();
  const [copyVendorLink, { isLoading: copying }] = useCopyVendorLinkMutation();
  const [reopenTicket, { isLoading: reopening }] = useReopenTicketMutation();
  const [convertTicket, { isLoading: converting }] = useConvertTicketMutation();
  const [convertOpen, setConvertOpen] = useState(false);
  const [convertForm] = Form.useForm();
  const [selectedRecipientEmail, setSelectedRecipientEmail] = useState("");
  const [copyLinkUrl, setCopyLinkUrl] = useState("");
  const [copyLinkModalOpen, setCopyLinkModalOpen] = useState(false);

  const refreshAll = () => {
    refetch();
    onRefresh?.();
  };

  if (!ticket) return null;
  if (!evEnabled) {
    return (
      <Card>
        <Alert
          type="warning"
          showIcon
          message="External vendor workflow is disabled for this organization"
          description="An organization admin can enable vendor assignments under Settings → Ticket settings."
        />
      </Card>
    );
  }

  const activeAssignment = (details?.vendorAssignments || []).find((a) => a.isActive);
  const activeRecipients = activeAssignment?.recipientEmails || [];
  const selectedRecipient = activeRecipients.includes(selectedRecipientEmail)
    ? selectedRecipientEmail
    : activeRecipients[0];
  const pendingApproval = (details?.approvals || []).find((a) => a.status === "PENDING_APPROVAL");
  const activeGrant = (details?.accessGrants || [])[0];
  const pendingSubmission = (details?.resolutionSubmissions || []).find(
    (s) => s.status === "PENDING_VALIDATION",
  );

  const handlePreviewOrAssign = async (previewOnly) => {
    try {
      const values = await form.validateFields();
      const res = await assignVendor({ ticketId: ticket.id, ...values, previewOnly }).unwrap();
      if (previewOnly) {
        setPreviewData(res?.data?.preview || null);
      } else {
        message.success(
          res?.data?.approvalRequired
            ? "Branch Head approval requested"
            : "Assigned to external vendor",
        );
        setAssignOpen(false);
        setPreviewData(null);
        form.resetFields();
        refreshAll();
      }
    } catch (err) {
      message.error(err?.data?.message || "Failed to assign vendor");
    }
  };

  const handleApproval = (decision) => {
    let remarks = "";
    Modal.confirm({
      title: decision === "APPROVE" ? "Approve External Vendor Request" : "Reject External Vendor Request",
      content: (
        <TextArea
          rows={3}
          placeholder={decision === "REJECT" ? "Remarks (required)" : "Optional remarks"}
          onChange={(e) => {
            remarks = e.target.value;
          }}
        />
      ),
      onOk: async () => {
        if (decision === "REJECT" && !remarks.trim()) {
          message.error("Remarks are required when rejecting");
          return Promise.reject();
        }
        await approveRequest({ ticketId: ticket.id, decision, remarks }).unwrap();
        message.success(decision === "APPROVE" ? "Approved and assigned" : "Request rejected");
        refreshAll();
      },
    });
  };

  const handleCompletionReview = (action) => {
    if (action === "APPROVE_AND_CLOSE") {
      Modal.confirm({
        title: "Approve Completion & Close Ticket",
        content:
          "Are you sure you want to close this ticket? The external vendor will no longer have access to this ticket. All ticket history, comments and attachments will remain available to authorized internal users.",
        okText: "Approve and Close",
        onOk: async () => {
          await reviewCompletion({ ticketId: ticket.id, action }).unwrap();
          message.success("Ticket closed and vendor access revoked");
          refreshAll();
        },
      });
      return;
    }

    let remarks = "";
    Modal.confirm({
      title: action === "REJECT" ? "Reject Completion" : "Request Additional Evidence",
      content: (
        <TextArea
          rows={3}
          placeholder="Remarks (required)"
          onChange={(e) => {
            remarks = e.target.value;
          }}
        />
      ),
      onOk: async () => {
        if (!remarks.trim()) {
          message.error("Remarks are required");
          return Promise.reject();
        }
        await reviewCompletion({ ticketId: ticket.id, action, remarks }).unwrap();
        message.success("Updated");
        refreshAll();
      },
    });
  };

  const handleReopen = () => {
    let reason = "";
    Modal.confirm({
      title: "Reopen Ticket",
      content: (
        <TextArea
          rows={3}
          placeholder="Reopening reason (required)"
          onChange={(e) => {
            reason = e.target.value;
          }}
        />
      ),
      onOk: async () => {
        if (!reason.trim()) {
          message.error("Reopening reason is required");
          return Promise.reject();
        }
        await reopenTicket({ ticketId: ticket.id, reason }).unwrap();
        message.success("Ticket reopened");
        refreshAll();
      },
    });
  };

  return (
    <Card
      title={
        <Flex wrap="wrap" gap={8} align="center" justify="flex-start">
          <ShopOutlined />
          <span>External Vendor Fulfillment</span>
          {details?.fulfillmentType && <Tag color="blue">{details.fulfillmentType}</Tag>}
          {details?.vendorWorkStatus && <Tag color="gold">{details.vendorWorkStatus}</Tag>}
        </Flex>
      }
      extra={
        <Flex wrap="wrap" gap={8} justify="flex-end">
          {ticket.status !== "CLOSED" && (canConvert || canAssign) && (
            <>
              {canConvert && <Button size="small" onClick={() => setConvertOpen(true)}>
                Change Type / Fulfillment
              </Button>}
              {canAssign && <Button type="primary" size="small" onClick={() => setAssignOpen(true)}>
                Assign to External Vendor
              </Button>}
            </>
          )}
          {ticket.status === "CLOSED" && canReopen && (
            <Button size="small" icon={<RedoOutlined />} loading={reopening} onClick={handleReopen}>
              Reopen Ticket
            </Button>
          )}
        </Flex>
      }
      style={{ marginTop: 16 }}
    >
      {pendingApproval && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Branch Head Approval Pending for Vendor: ${pendingApproval.vendor?.name}`}
          action={canApprove ? (
            <Space>
              <Button size="small" type="primary" loading={approving} onClick={() => handleApproval("APPROVE")}>
                Approve
              </Button>
              <Button size="small" danger loading={approving} onClick={() => handleApproval("REJECT")}>
                Reject
              </Button>
            </Space>
          ) : undefined}
        />
      )}

      {pendingSubmission && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Vendor Submitted Completion — Validation Required"
          description={
            <div>
              <Paragraph style={{ marginBottom: 4 }}>
                <Text strong>Work Completed:</Text> {pendingSubmission.workCompleted}
              </Paragraph>
              <Paragraph style={{ marginBottom: 8 }}>
                <Text strong>Resolution:</Text> {pendingSubmission.resolutionSummary}
              </Paragraph>
              {canApprove && <Flex wrap gap={8}>
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  loading={reviewing}
                  onClick={() => handleCompletionReview("APPROVE_AND_CLOSE")}
                >
                  Approve and Close
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<CloseCircleOutlined />}
                  loading={reviewing}
                  onClick={() => handleCompletionReview("REJECT")}
                >
                  Reject Completion
                </Button>
                <Button
                  size="small"
                  loading={reviewing}
                  onClick={() => handleCompletionReview("REQUEST_EVIDENCE")}
                >
                  Request Additional Evidence
                </Button>
              </Flex>}
            </div>
          }
        />
      )}

      {activeAssignment ? (
        <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
          <Descriptions.Item label="Vendor">{activeAssignment.vendor?.name}</Descriptions.Item>
          <Descriptions.Item label="Work Status">{activeAssignment.workStatus}</Descriptions.Item>
          <Descriptions.Item label="Recipients">{(activeAssignment.recipientEmails || []).join(", ")}</Descriptions.Item>
          <Descriptions.Item label="Access Expires">
            {activeGrant?.expiresAt ? new Date(activeGrant.expiresAt).toLocaleString() : "N/A"}
          </Descriptions.Item>
          {canAssign && <Descriptions.Item label="Actions" span={2}>
            <Flex vertical gap={8} style={{ width: "100%" }}>
              <Select
                aria-label="Vendor link recipient"
                size="small"
                style={{ width: "min(100%, 340px)" }}
                value={selectedRecipient}
                placeholder="Choose an approved recipient"
                options={activeRecipients.map((email) => ({ value: email, label: email }))}
                onChange={setSelectedRecipientEmail}
              />
              <Flex wrap gap={8}>
                <Button
                  size="small"
                  icon={<MailOutlined />}
                  loading={resending}
                  onClick={async () => {
                    try {
                      await resendLink({ ticketId: ticket.id, recipientEmail: selectedRecipient }).unwrap();
                      message.success(`Secure link emailed to ${selectedRecipient}`);
                      refreshAll();
                    } catch (error) {
                      message.error(error?.data?.message || "Could not email the secure link");
                    }
                  }}
                  disabled={!selectedRecipient}
                >
                  Email Link
                </Button>
                <Button
                  type="primary"
                  size="small"
                  icon={<CopyOutlined />}
                  loading={copying}
                  disabled={!selectedRecipient}
                  onClick={async () => {
                    try {
                      const response = await copyVendorLink({
                        ticketId: ticket.id,
                        recipientEmail: selectedRecipient,
                      }).unwrap();
                      const accessUrl = response?.data?.accessUrl;
                      if (!accessUrl) throw new Error("The secure link was not returned");
                      setCopyLinkUrl(accessUrl);
                      setCopyLinkModalOpen(true);
                      try {
                        await navigator.clipboard.writeText(accessUrl);
                        message.success("Secure link copied. Share it only with the selected recipient.");
                      } catch {
                        message.info("The secure link is ready. Copy it from the dialog.");
                      }
                      refreshAll();
                    } catch (error) {
                      message.error(error?.data?.message || error?.message || "Could not create the secure link");
                    }
                  }}
                >
                  Copy Link
                </Button>
                {activeRecipients.length > 1 && (
                  <Button
                    size="small"
                    icon={<RedoOutlined />}
                    loading={resending}
                    onClick={async () => {
                      try {
                        await resendLink({ ticketId: ticket.id }).unwrap();
                        message.success("Secure links emailed to all approved recipients");
                        refreshAll();
                      } catch (error) {
                        message.error(error?.data?.message || "Could not resend secure links");
                      }
                    }}
                  >
                    Resend to All
                  </Button>
                )}
                <Button
                  size="small"
                  danger
                  icon={<StopOutlined />}
                  loading={revoking}
                  onClick={async () => {
                    await revokeAccess({ ticketId: ticket.id, reason: "Revoked from ticket detail" }).unwrap();
                    message.success("Vendor access revoked");
                    refreshAll();
                  }}
                >
                  Revoke Access
                </Button>
              </Flex>
            </Flex>
          </Descriptions.Item>}
        </Descriptions>
      ) : (
        <Text type="secondary">No active external vendor assignment.</Text>
      )}

      {canAssign && <Modal
        title="Secure vendor link"
        open={copyLinkModalOpen}
        onCancel={() => setCopyLinkModalOpen(false)}
        okText="Copy link"
        onOk={async () => {
          try {
            await navigator.clipboard.writeText(copyLinkUrl);
            message.success("Secure link copied");
            setCopyLinkModalOpen(false);
          } catch {
            message.error("Copy was blocked by the browser. Select and copy the link manually.");
          }
        }}
      >
        <Alert
          type="warning"
          showIcon
          message={`Share this link only with ${selectedRecipient || "the selected recipient"}.`}
          description="The recipient must verify using the one-time code sent to their approved email address."
          style={{ marginBottom: 12 }}
        />
        <Input value={copyLinkUrl} readOnly onFocus={(event) => event.target.select()} />
      </Modal>}

      {canAssign && <Modal
        title="Assign to External Vendor"
        open={assignOpen}
        onCancel={() => {
          setAssignOpen(false);
          setPreviewData(null);
        }}
        footer={[
          <Button key="cancel" onClick={() => setAssignOpen(false)}>Cancel</Button>,
          <Button key="preview" onClick={() => handlePreviewOrAssign(true)} loading={assigning}>
            Preview Email
          </Button>,
          <Button key="submit" type="primary" onClick={() => handlePreviewOrAssign(false)} loading={assigning}>
            Assign Vendor
          </Button>,
        ]}
        width={640}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="vendorId" label="Select Vendor" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              filterOption={(input, option) =>
                String(option?.label ?? "").toLowerCase().includes(input.trim().toLowerCase())
              }
              placeholder="Choose vendor"
              onChange={(val) => {
                setSelectedVendorId(val);
                const v = vendors.find((x) => x.id === val);
                if (v) form.setFieldValue("recipientEmails", [v.email]);
              }}
              options={vendors.map((v) => ({ value: v.id, label: `${v.name} (${v.code})` }))}
            />
          </Form.Item>
          <Form.Item name="recipientEmails" label="Authorized Email Recipients" rules={[{ required: true }]}>
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder="Select authorized vendor emails"
              options={vendorEmails.map((e) => ({ value: e, label: e }))}
            />
          </Form.Item>
          <Form.Item name="instructions" label="Vendor Instructions">
            <TextArea rows={3} placeholder="Special instructions for the vendor..." />
          </Form.Item>
        </Form>

        {previewData && (
          <Alert
            type="info"
            message={`Email Preview — ${previewData.ticketNo}`}
            description={
              <div style={{ fontSize: 12 }}>
                <div><strong>To:</strong> {(previewData.recipientEmails || []).join(", ")}</div>
                <div><strong>Branch:</strong> {previewData.branchName} ({previewData.branchAddress || "N/A"})</div>
                <div><strong>Priority:</strong> {previewData.priority}</div>
                <div><strong>Approval Required:</strong> {previewData.requiresApproval ? "Yes (Branch Head)" : "No"}</div>
              </div>
            }
          />
        )}
      </Modal>}

      {canConvert && <Modal
        title="Change Ticket Type / Fulfillment"
        open={convertOpen}
        onCancel={() => setConvertOpen(false)}
        confirmLoading={converting}
        onOk={async () => {
          try {
            const values = await convertForm.validateFields();
            await convertTicket({ ticketId: ticket.id, ...values }).unwrap();
            message.success("Ticket updated");
            setConvertOpen(false);
            convertForm.resetFields();
            refreshAll();
          } catch (err) {
            message.error(err?.data?.message || "Conversion failed");
          }
        }}
      >
        <Form form={convertForm} layout="vertical">
          <Form.Item name="operation" label="Operation" rules={[{ required: true }]}>
            <Select
              placeholder="Select operation"
              options={[
                { value: "RETURN_TO_INTERNAL", label: "Return to Internal Team (preserves customer)" },
                { value: "REMOVE_VENDOR", label: "Remove Vendor Assignment" },
                { value: "CONVERT_TO_INTERNAL", label: "Convert to Internal Ticket" },
              ]}
            />
          </Form.Item>
          <Form.Item name="reason" label="Conversion Reason" rules={[{ required: true, min: 3 }]}>
            <TextArea rows={3} placeholder="Explain why this ticket classification or fulfillment is changing..." />
          </Form.Item>
        </Form>
      </Modal>}
    </Card>
  );
}
