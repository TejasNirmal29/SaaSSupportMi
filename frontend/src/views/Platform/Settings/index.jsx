import { useState } from "react";
import { Button, Space } from "antd";
import SettingsSection from "@views/SuperAdmin/Settings/SettingsSection";
import SupportManagement from "./SupportManagement";
import { Card, Typography } from "antd";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";

const { Paragraph, Text } = Typography;

export default function PlatformSettings() {
  const [security, setSecurity] = useState("mfa");
  return (
    <AppLayout>
      <PageShell
        title="Settings"
        subtitle="Platform system settings"
        roleTag="Platform"
        backPath={Constants.Paths.PLATFORM_HOME}
      >
        <Card title="Security & connections" style={{ marginBottom: 20 }}>
          <Space wrap style={{ marginBottom: 16 }}>
            <Button onClick={() => setSecurity("mfa")} type={security === "mfa" ? "primary" : "default"}>MFA authentication</Button>
            <Button onClick={() => setSecurity("devices")} type={security === "devices" ? "primary" : "default"}>Devices & Sessions</Button>
          </Space>
          <SettingsSection key={security} section={security} />
        </Card>
        <SupportManagement />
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
