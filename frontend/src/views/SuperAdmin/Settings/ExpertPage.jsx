import { Alert, Button, Card, Spin, Typography } from "antd";
import {
  CustomerServiceOutlined,
  MailOutlined,
  PhoneOutlined,
} from "@ant-design/icons";
import { useGetSupportContactQuery } from "@redux/api/settingsApi";
import "./settingsDetails.css";

export default function ExpertPage() {
  const contact = useGetSupportContactQuery();
  const details = contact.data?.data;
  return (
    <Card className="settings-hub__panel settings-details" bordered={false}>
      <div className="settings-details__banner">
        <span className="settings-details__icon">
          <CustomerServiceOutlined />
        </span>
        <div>
          <Typography.Title level={4}>Talk to an Expert</Typography.Title>
          <Typography.Text type="secondary">
            Contact the Racca Infotech team for help with SupportMi.
          </Typography.Text>
        </div>
      </div>
      {contact.isLoading && <Spin />}
      {contact.isError && (
        <Alert
          type="error"
          message="Could not load contact details."
          action={<Button onClick={contact.refetch}>Retry</Button>}
        />
      )}
      {details && (
        <div className="settings-details__contacts">
          {details.phone && (
            <article>
              <span className="settings-details__icon">
                <PhoneOutlined />
              </span>
              <Typography.Title level={5}>Phone support</Typography.Title>
              <Typography.Text>{details.phone}</Typography.Text>
              <Typography.Text type="secondary">
            Call the support team to discuss your Support MI question.
          </Typography.Text>
              <Button
                href={"tel:" + details.phone.replace(/[^\d+]/g, "")}
                icon={<PhoneOutlined />}
              >
                Call support
              </Button>
            </article>
          )}
          {details.email && (
            <article>
              <span className="settings-details__icon">
                <MailOutlined />
              </span>
              <Typography.Title level={5}>Email support</Typography.Title>
              <Typography.Text>{details.email}</Typography.Text>
              <Typography.Text type="secondary">
            Send a message with details about what you need help with.
          </Typography.Text>
              <Button
                href={
                  "mailto:" +
                  encodeURIComponent(details.email) +
                  "?subject=SupportMi%20Support"
                }
                icon={<MailOutlined />}
              >
                Email support
              </Button>
            </article>
          )}
        </div>
      )}
    </Card>
  );
}
