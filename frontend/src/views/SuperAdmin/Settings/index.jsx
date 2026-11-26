import { useMemo } from "react";
import { Flex, Typography, Grid, Card } from "antd";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  SafetyCertificateOutlined,
  AppstoreOutlined,
  ApartmentOutlined,
  BankOutlined,
  AuditOutlined,
  UserOutlined,
  LockOutlined,
  CloudOutlined,
  CreditCardOutlined,
  QuestionCircleOutlined,
  BellOutlined,
  MessageOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import PlanUsageCard from "@components/PlanUsageCard";
import Constants from "@constants";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

const BRAND = "#701a40";

const ORG_LINKS = [
  {
    key: "billing",
    label: "Billing & subscription",
    description: "Choose a plan and manage recurring payments",
    icon: <CreditCardOutlined />,
    path: "/super-admin/billing",
    color: "#701a40",
  },
  {
    key: "roles",
    label: "Roles & Permissions",
    description: "Who can do what in your workspace",
    icon: <SafetyCertificateOutlined />,
    path: "/super-admin/roles",
    color: "#4338ca",
    permissionKey: P.ROLES_MANAGE,
  },
  {
    key: "ticket-categories",
    label: "Ticket Categories",
    description: "Manage the categories used on tickets and canned responses",
    icon: <AppstoreOutlined />,
    path: "/super-admin/ticket-categories",
    color: "#312e81",
    permissionKey: P.CATALOG_READ,
  },
  {
    key: "sla-settings",
    label: "SLA settings",
    description: "Configure resolution targets and escalation reminders",
    icon: <BellOutlined />,
    path: "/super-admin/settings/sla",
    color: "#ef4444",
    permissionKey: P.SETTINGS_READ,
    featureKey: "sla",
  },
  {
    key: "canned-responses",
    label: "Canned responses",
    description: "Manage reusable ticket reply templates",
    icon: <MessageOutlined />,
    path: "/super-admin/settings/canned-responses",
    color: "#0891b2",
    permissionKey: P.SETTINGS_READ,
  },
  {
    key: "departments",
    label: "Departments",
    description: "Org structure for tickets",
    icon: <ApartmentOutlined />,
    path: "/super-admin/departments",
    color: "#4f46e5",
    permissionKey: P.DEPARTMENTS_READ,
  },
  {
    key: "branches",
    label: "Branches",
    description: "Offices, members, and branch ticket scope",
    icon: <BankOutlined />,
    path: Constants.Paths.ADMIN_BRANCHES,
    color: "#0f766e",
    permissionKey: P.BRANCHES_READ,
  },
  {
    key: "audit-trail",
    label: "Audit Log",
    description: "Who changed what, and when",
    icon: <AuditOutlined />,
    path: "/super-admin/audit-trail",
    color: "#7c3aed",
    permissionKey: P.AUDIT_READ,
    featureKey: "auditLogs",
  },
];

const ACCOUNT_LINKS = [
  {
    key: "profile",
    label: "Profile",
    description: "Your name, contact, and details",
    icon: <UserOutlined />,
    path: "/super-admin/profile",
    color: "#701a40",
  },
  {
    key: "password",
    label: "Change password",
    description: "Update your sign-in password",
    icon: <LockOutlined />,
    path: "/auth/change-password",
    color: "#b45309",
  },
];

const HELP_LINKS = [
  {
    key: "help-guides",
    label: "Help & guides",
    description: "How to raise tickets, email, home, and setup — step by step",
    icon: <QuestionCircleOutlined />,
    path: Constants.Paths.ADMIN_HELP_GUIDES,
    color: "#0f766e",
  },
];

function SettingsTile({ item, onClick }) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const iconSize = isMobile ? 40 : 48;

  return (
    <Card
      hoverable
      onClick={onClick}
      style={{
        borderRadius: 12,
        border: "1px solid #e8ecf1",
        height: "100%",
        cursor: "pointer",
      }}
      styles={{ body: { padding: isMobile ? 16 : 20 } }}
    >
      <Flex gap={14} align="flex-start">
        <Flex
          align="center"
          justify="center"
          style={{
            width: iconSize,
            height: iconSize,
            borderRadius: 12,
            background: `${item.color}14`,
            color: item.color,
            fontSize: isMobile ? 20 : 22,
            flexShrink: 0,
          }}
        >
          {item.icon}
        </Flex>
        <Flex vertical gap={2}>
          <Text strong style={{ fontSize: 15, color: "#0f172a" }}>
            {item.label}
          </Text>
          <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.4 }}>
            {item.description}
          </Text>
        </Flex>
      </Flex>
    </Card>
  );
}

function Section({ title, children }) {
  return (
    <Flex vertical gap={12} style={{ marginBottom: 28 }}>
      <Title level={5} style={{ margin: 0, color: BRAND }}>
        {title}
      </Title>
      {children}
    </Flex>
  );
}

export default function OrgAdminSettings() {
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth.user);
  const screens = useBreakpoint();

  const orgLinks = useMemo(
    () =>
      ORG_LINKS.filter((item) => {
        if (item.permissionKey && !hasPermission(user, item.permissionKey)) {
          return false;
        }
        if (item.featureKey && !hasPlanFeature(user, item.featureKey)) {
          return false;
        }
        return true;
      }),
    [user],
  );

  const cols = screens.md ? 2 : 1;

  return (
    <AppLayout>
      <PageShell
        title="Settings"
        subtitle="Organization configuration and your account"
        backPath={Constants.Paths.ADMIN_HOME}
      >
        <Section title="Organization">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
              marginBottom: 16,
            }}
          >
            {orgLinks.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
          <Flex vertical gap={8}>
            <Flex align="center" gap={8}>
              <CloudOutlined style={{ color: "#2563eb" }} />
              <Text strong style={{ fontSize: 13 }}>
                Plan &amp; usage
              </Text>
            </Flex>
            <PlanUsageCard />
          </Flex>
        </Section>

        <Section title="Account">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
            }}
          >
            {ACCOUNT_LINKS.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        </Section>

        <Section title="Help">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
            }}
          >
            {HELP_LINKS.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        </Section>
      </PageShell>
    </AppLayout>
  );
}
