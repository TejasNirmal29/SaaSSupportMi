import { Card, Typography } from "antd";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";

const { Paragraph, Text } = Typography;

export default function PlatformSettings() {
  return (
    <AppLayout>
      <PageShell
        title="Settings"
        subtitle="Platform system settings"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_HOME}
      >
        <Card>
          <Paragraph>
            System-wide settings (API keys, integrations, branding) will live
            here.
          </Paragraph>
          <Text type="secondary">
            Configure SMTP, CORS, and secrets via environment variables for now.
          </Text>
        </Card>
      </PageShell>
    </AppLayout>
  );
}
