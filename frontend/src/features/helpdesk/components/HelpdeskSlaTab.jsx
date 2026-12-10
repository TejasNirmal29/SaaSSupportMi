import { useEffect } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Form,
  InputNumber,
  Row,
  Skeleton,
  Switch,
  Typography,
} from "antd";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  useGetTicketSettingsQuery,
  useUpdateTicketSettingsMutation,
} from "@redux/api/helpdeskApi";
import { BRAND, PRIORITIES } from "@features/helpdesk/helpdeskUtils";

export default function HelpdeskSlaTab({ canEdit }) {
  const notify = useNotifier();
  const { data, isLoading } = useGetTicketSettingsQuery();
  const [update, { isLoading: saving }] = useUpdateTicketSettingsMutation();
  const [form] = Form.useForm();

  useEffect(() => {
    if (data) form.setFieldsValue(data);
  }, [data, form]);

  const onFinish = async (values) => {
    try {
      await update(values).unwrap();
      notify("success", { message: "Ticket settings saved" });
    } catch (err) {
      notify("error", {
        message: "Save failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  if (isLoading) return <Skeleton active />;

  return (
    <Card style={{ borderRadius: 12 }}>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 20 }}
        message="SLA & escalation"
        description="Resolution targets apply when a ticket is created or priority changes."
      />
      <Form
        form={form}
        layout="vertical"
        onFinish={onFinish}
        style={{ maxWidth: 640 }}
        disabled={!canEdit}
      >
        <Typography.Title level={5} style={{ marginTop: 0 }}>
          Resolution SLA (hours by priority)
        </Typography.Title>
        <Row gutter={16}>
          {PRIORITIES.map((p) => (
            <Col xs={12} sm={6} key={p}>
              <Form.Item name={["slaHours", p]} label={p}>
                <InputNumber min={1} max={720} style={{ width: "100%" }} addonAfter="h" />
              </Form.Item>
            </Col>
          ))}
        </Row>
        <Divider />
        <Typography.Title level={5}>Escalation</Typography.Title>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item
              name="escalationTechHours"
              label="User reminder (hours)"
              extra="Remind assignee when a ticket stays open past this many hours"
            >
              <InputNumber min={1} max={720} style={{ width: "100%" }} addonAfter="h" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="escalationAdminHours"
              label="Admin escalation (hours)"
              extra="Notify admins when overdue beyond this threshold"
            >
              <InputNumber min={1} max={720} style={{ width: "100%" }} addonAfter="h" />
            </Form.Item>
          </Col>
        </Row>
        <Divider />
        <Typography.Title level={5}>External vendor workflow</Typography.Title>
        <Typography.Paragraph type="secondary">
          Enable organization-wide vendor assignment and secure vendor ticket access. This remains off until an organization admin enables it.
        </Typography.Paragraph>
        <Form.Item
          name={["externalVendor", "enabled"]}
          label="Allow external vendor assignments"
          valuePropName="checked"
          extra="When off, tickets can only be fulfilled by internal teams."
        >
          <Switch checkedChildren="Enabled" unCheckedChildren="Disabled" />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item
              name={["externalVendor", "requireBranchHeadApproval"]}
              label="Require Branch Head approval"
              valuePropName="checked"
              extra="Hold assignments until the branch head approves."
            >
              <Switch checkedChildren="Required" unCheckedChildren="Not required" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name={["externalVendor", "accessValidityDays"]}
              label="Vendor link validity (days)"
              extra="Vendor access links expire after this period."
            >
              <InputNumber min={1} max={90} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        {canEdit ? (
          <Button
            type="primary"
            htmlType="submit"
            loading={saving}
            style={{ background: BRAND, borderColor: BRAND }}
          >
            Save ticket settings
          </Button>
        ) : (
          <Alert
            type="warning"
            showIcon
            message="Only organization admins can change SLA settings."
          />
        )}
      </Form>
    </Card>
  );
}
