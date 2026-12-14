import { useEffect } from "react";
import { Alert, Button, Card, Checkbox, Col, Divider, Form, InputNumber, Row, Skeleton, Switch, Typography } from "antd";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { useGetTicketSettingsQuery, useUpdateTicketSettingsMutation } from "@redux/api/helpdeskApi";
import { BRAND, formatUploadLimit } from "@features/helpdesk/helpdeskUtils";

const FILE_TYPES = [
  { label: "PDF", value: "pdf" },
  { label: "JPG", value: "jpg" },
  { label: "JPEG", value: "jpeg" },
  { label: "PNG", value: "png" },
  { label: "WEBP", value: "webp" },
];

function AttachmentRules({ typesName, maxName, maxBytes, label }) {
  return (
    <Card size="small" title={label} style={{ height: "100%" }}>
      <Form.Item
        name={typesName}
        label="Allowed file types"
        rules={[{ required: true, type: "array", min: 1, message: "Select at least one file type" }]}
      >
        <Checkbox.Group options={FILE_TYPES} />
      </Form.Item>
      <Form.Item
        name={maxName}
        label="Maximum file size"
        rules={[{ required: true, type: "number", min: 0.1, max: maxBytes / 1_000_000 }]}
        extra={`Hard maximum ${formatUploadLimit(maxBytes)}`}
      >
        <InputNumber min={0.1} max={maxBytes / 1_000_000} step={0.1} precision={6} style={{ width: "100%" }} addonAfter="MB" />
      </Form.Item>
    </Card>
  );
}

export default function HelpdeskRulesTab({ canEdit }) {
  const notify = useNotifier();
  const { data, isLoading } = useGetTicketSettingsQuery();
  const [update, { isLoading: saving }] = useUpdateTicketSettingsMutation();
  const [form] = Form.useForm();

  useEffect(() => {
    if (!data) return;
    form.setFieldsValue({
      ...data,
      ticketRules: {
        ...data.ticketRules,
        customerMaxFileBytes: (data.ticketRules?.customerMaxFileBytes ?? 10_000_000) / 1_000_000,
        vendorMaxFileBytes: (data.ticketRules?.vendorMaxFileBytes ?? 4_999_999) / 1_000_000,
      },
    });
  }, [data, form]);

  const onFinish = async (values) => {
    try {
      await update({
        ticketRules: {
          ...values.ticketRules,
          customerMaxFileBytes: Math.floor(values.ticketRules.customerMaxFileBytes * 1_000_000),
          vendorMaxFileBytes: Math.floor(values.ticketRules.vendorMaxFileBytes * 1_000_000),
        },
        externalVendor: values.externalVendor,
      }).unwrap();
      notify("success", { message: "Ticket rules saved" });
    } catch (err) {
      notify("error", { message: "Save failed", description: Helpers.errorHandler(err) });
    }
  };

  if (isLoading) return <Skeleton active />;

  return (
    <Card style={{ borderRadius: 12 }}>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 20 }}
        message="Choose which ticket workflows your organization can use"
        description="Internal tickets remain available. Customer tickets and vendor fulfillment are controlled independently, so you can enable either one or both."
      />
      <Form form={form} layout="vertical" onFinish={onFinish} disabled={!canEdit}>
        <Typography.Title level={5}>Available ticket workflows</Typography.Title>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Card size="small" title="Customer tickets" style={{ height: "100%" }}>
              <Form.Item
                name={["ticketRules", "customerEnabled"]}
                label="Allow customer tickets"
                valuePropName="checked"
                extra="When enabled, staff can choose Internal or Customer when creating a ticket."
              >
                <Switch checkedChildren="Enabled" unCheckedChildren="Disabled" />
              </Form.Item>
            </Card>
          </Col>
          <Col xs={24} md={12}>
            <Card size="small" title="Vendor fulfillment" style={{ height: "100%" }}>
              <Form.Item
                name={["externalVendor", "enabled"]}
                label="Allow vendor tickets and assignments"
                valuePropName="checked"
                extra="When enabled, users with vendor assignment permission can create or assign work to vendors."
              >
                <Switch checkedChildren="Enabled" unCheckedChildren="Disabled" />
              </Form.Item>
              <Form.Item
                name={["externalVendor", "requireBranchHeadApproval"]}
                label="Require Branch Head approval"
                valuePropName="checked"
                extra="Hold vendor assignments until the branch head approves."
              >
                <Switch checkedChildren="Required" unCheckedChildren="Not required" />
              </Form.Item>
              <Form.Item name={["externalVendor", "accessValidityDays"]} label="Vendor link validity (days)">
                <InputNumber min={1} max={90} style={{ width: "100%" }} />
              </Form.Item>
            </Card>
          </Col>
        </Row>
        <Divider />
        <Typography.Title level={5}>Attachment rules</Typography.Title>
        <Typography.Paragraph type="secondary">
          The server checks these rules and the actual file content. Customer uploads are capped at 10 MB; vendor evidence is capped below 5 MB.
        </Typography.Paragraph>
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <AttachmentRules
              typesName={["ticketRules", "customerAllowedTypes"]}
              maxName={["ticketRules", "customerMaxFileBytes"]}
              maxBytes={10_000_000}
              label="Customer ticket attachments"
            />
          </Col>
          <Col xs={24} lg={12}>
            <AttachmentRules
              typesName={["ticketRules", "vendorAllowedTypes"]}
              maxName={["ticketRules", "vendorMaxFileBytes"]}
              maxBytes={4_999_999}
              label="Vendor evidence attachments"
            />
          </Col>
        </Row>
        {canEdit ? (
          <Button type="primary" htmlType="submit" loading={saving} style={{ marginTop: 20, background: BRAND, borderColor: BRAND }}>
            Save ticket rules
          </Button>
        ) : (
          <Alert type="warning" showIcon style={{ marginTop: 20 }} message="Only organization admins with settings access can change ticket rules." />
        )}
      </Form>
    </Card>
  );
}
