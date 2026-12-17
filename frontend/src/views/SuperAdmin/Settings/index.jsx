import SettingsSection from "./SettingsSection";
import { useSearchParams } from "react-router-dom";
import { useMemo, useState } from "react";
import { Card, Flex, Grid, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  ApartmentOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BellOutlined,
  CreditCardOutlined,
  LockOutlined,
  MessageOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
  ArrowRightOutlined,
  CloudOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import PlanUsageCard from "@components/PlanUsageCard";
import Constants from "@constants";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

const { Text, Title } = Typography;
const { useBreakpoint } = Grid;

const ORG_LINKS = [
  {
    key: "profile",
    label: "Profile",
    description: "Update your name and contact details",
    icon: <UserOutlined />,
    path: "/super-admin/profile",
  },
  {
    key: "billing",
    label: "Billing & subscription",
    description: "Choose a plan and manage recurring payments",
    icon: <CreditCardOutlined />,
    path: "/super-admin/billing",
  },
  {
    key: "roles",
    label: "Roles & permissions",
    description: "Control what each role can do in your workspace",
    icon: <SafetyCertificateOutlined />,
    path: "/super-admin/roles",
    permissionKey: P.ROLES_MANAGE,
  },
  {
    key: "ticket-categories",
    label: "Ticket categories",
    description: "Manage categories used to organize tickets",
    icon: <AppstoreOutlined />,
    path: "/super-admin/ticket-categories",
    permissionKey: P.CATALOG_READ,
  },
  {
    key: "sla-settings",
    label: "Ticket settings",
    description: "Choose available ticket types and upload rules",
    icon: <BellOutlined />,
    path: "/super-admin/settings/sla",
    permissionKey: P.SETTINGS_READ,
  },
  {
    key: "canned-responses",
    label: "Canned responses",
    description: "Manage reusable ticket reply templates",
    icon: <MessageOutlined />,
    path: "/super-admin/settings/canned-responses",
    permissionKey: P.SETTINGS_READ,
  },
  {
    key: "departments",
    label: "Departments",
    description: "Manage teams and departments for ticket routing",
    icon: <ApartmentOutlined />,
    path: "/super-admin/departments",
    permissionKey: P.DEPARTMENTS_READ,
  },
  {
    key: "branches",
    label: "Branches",
    description: "Manage offices, members, and branch ticket scope",
    icon: <BankOutlined />,
    path: Constants.Paths.ADMIN_BRANCHES,
    permissionKey: P.BRANCHES_READ,
  },
  {
    key: "audit-trail",
    label: "Audit log",
    description: "Review organization activity and configuration changes",
    icon: <AuditOutlined />,
    path: "/super-admin/audit-trail",
    permissionKey: P.AUDIT_READ,
    featureKey: "auditLogs",
  },
];

const SECURITY_LINKS = [
  {
    key: "password",
    label: "Change password",
    description: "Update the password you use to sign in",
    icon: <LockOutlined />,
    path: "/auth/change-password",
  },
  { key: "mfa", label: "MFA authentication", icon: <SafetyCertificateOutlined /> },
  { key: "devices", label: "Devices & Sessions", icon: <CloudOutlined /> },
  { key: "recovery", label: "Recover your account", icon: <SafetyCertificateOutlined /> },
];

const HELP_LINKS = [
  { key: "feedback", label: "Feedback & Reviews", icon: <MessageOutlined /> },
  { key: "videos", label: "YouTube Videos", icon: <CloudOutlined /> },
  { key: "faq", label: "FAQ", icon: <QuestionCircleOutlined /> },
  { key: "expert", label: "Talk to an Expert", icon: <UserOutlined /> },
  {
    key: "help-guides",
    label: "Help & guides",
    description: "Step-by-step guides for tickets, reports, and setup",
    icon: <QuestionCircleOutlined />,
    path: Constants.Paths.ADMIN_HELP_GUIDES,
  },
];

const GROUPS = [
  {
    key: "organization",
    label: "My organization",
    description: "Workspace configuration, billing, and usage",
  },
  { key: "account", label: "My account", description: "Your profile" },
  {
    key: "security",
    label: "Security & connections",
    description: "Sign-in and access controls",
  },
  {
    key: "help",
    label: "Help & support",
    description: "Guides and product support resources",
  },
];

function SettingRow({ item, onClick }) {
  return (
    <button className="settings-hub__row" type="button" onClick={onClick}>
      <span className="settings-hub__row-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="settings-hub__row-copy">
        <span className="settings-hub__row-title">{item.label}</span>
      </span>
      <ArrowRightOutlined className="settings-hub__row-arrow" aria-hidden="true" />
    </button>
  );
}

export default function OrgAdminSettings() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const section = params.get("section") || "";
  const user = useSelector((state) => state.auth.user);
  const screens = useBreakpoint();
  const [openGroup, setOpenGroup] = useState(null);
  const [submenuPosition, setSubmenuPosition] = useState({ top: 12, left: 12 });

  const orgLinks = useMemo(
    () =>
      ORG_LINKS.filter((item) => {
        if (item.permissionKey && !hasPermission(user, item.permissionKey)) {
          return false;
        }
        return !item.featureKey || hasPlanFeature(user, item.featureKey);
      }),
    [user],
  );

  const employee = user?.role === "EMPLOYEE";
  const groupItems = {
    organization: employee ? [] : orgLinks.filter(item => item.key !== "profile"),
    account: employee ? [{ key: "profile", label: "Profile", icon: <UserOutlined />, path: "/agent/profile" }] : orgLinks.filter(item => item.key === "profile"),
    security: SECURITY_LINKS,
    help: HELP_LINKS,
  };
  const isMobile = !screens.md;

  const openGroupAt = (target, groupKey) => {
    setOpenGroup(groupKey);
    if (!screens.md || window.matchMedia?.("(hover: none)").matches) return;

    const anchor = target.getBoundingClientRect();
    const navigation = target.closest(".settings-hub__navigation")?.getBoundingClientRect();
    const itemCount = groupItems[groupKey].length + (groupKey === "organization" ? 1 : 0);
    const maxHeight = Math.min(560, window.innerHeight - 24, window.innerHeight * 0.72);
    const estimatedHeight = Math.min(maxHeight, itemCount * 62 + 20);
    const top = Math.max(12, Math.min(anchor.top, window.innerHeight - estimatedHeight - 12));
    const width = Math.min(320, window.innerWidth - 40);
    const left = Math.max(12, Math.min((navigation?.right ?? anchor.right) - 1, window.innerWidth - width - 12));
    setSubmenuPosition({ top, left });
  };

  const openGroupFromFocus = (event, groupKey) => {
    if (event.currentTarget.matches(":focus-visible")) openGroupAt(event.currentTarget, groupKey);
  };

  const toggleGroupOnTouch = (groupKey) => {
    if (!screens.md || window.matchMedia?.("(hover: none)").matches) {
      setOpenGroup((current) => (current === groupKey ? null : groupKey));
    }
  };

  const selectSetting = (item) => {
    setOpenGroup(null);
    if (item.key === "usage") {
      document.querySelector(".settings-hub__usage")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (item.path) navigate(item.path);
    else setParams({ section: item.key });
  };

  return (
    <AppLayout>
      <PageShell
        title="Settings"
        subtitle="Manage your account and organization settings."
        backPath={employee ? Constants.Paths.AGENT_HOME : Constants.Paths.ADMIN_HOME}
      >
        <div className="settings-hub">
          <nav
            className="settings-hub__navigation"
            aria-label="Settings groups"
            onMouseLeave={() => setOpenGroup(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpenGroup(null);
            }}
          >
            <div className="settings-hub__navigation-heading">Settings</div>
            {GROUPS.filter(group => !employee || group.key !== "organization").map((group) => (
              <button
                key={group.key}
                type="button"
                className={`settings-hub__group${openGroup === group.key ? " is-active" : ""}`}
                aria-expanded={openGroup === group.key}
                aria-haspopup="true"
                onMouseEnter={(event) => { if (screens.md && !window.matchMedia?.("(hover: none)").matches) openGroupAt(event.currentTarget, group.key); }}
                onFocus={(event) => openGroupFromFocus(event, group.key)}
                onClick={() => toggleGroupOnTouch(group.key)}
              >
                <span>{group.label}</span>
                <ArrowRightOutlined aria-hidden="true" />
              </button>
            ))}

            {openGroup && (
              <div
                className="settings-hub__submenu"
                style={{ top: `${submenuPosition.top}px`, left: `${submenuPosition.left}px` }}
                aria-label={`${GROUPS.find((group) => group.key === openGroup)?.label} settings`}
              >
                {groupItems[openGroup].map((item) => (
                  <SettingRow
                    key={item.key}
                    item={item}
                    onClick={() => selectSetting(item)}
                  />
                ))}
                {openGroup === "organization" && (
                  <SettingRow
                    item={{
                      key: "usage",
                      label: "Plan & usage",
                      icon: <CloudOutlined />,
                    }}
                    onClick={() => selectSetting({ key: "usage" })}
                  />
                )}
              </div>
            )}
          </nav>

          <main className="settings-hub__content">
            {["feedback", "videos", "faq", "expert", "mfa", "devices", "recovery"].includes(section) ?
              <SettingsSection key={section} section={section} /> :
            <Card className="settings-hub__panel" bordered={false}>
              <div className="settings-hub__panel-heading">
                <div>
                  <Title level={4} className="settings-hub__panel-title">
                    Organization settings
                  </Title>
                  <Text className="settings-hub__panel-description">
                    Manage your subscription, organization access, ticket workflows, and usage.
                  </Text>
                </div>
              </div>
              <section className="settings-hub__usage">
                <Flex align="center" gap={9} className="settings-hub__usage-heading">
                  <CloudOutlined />
                  <Text strong>Plan &amp; usage</Text>
                </Flex>
                <PlanUsageCard />
              </section>
            </Card>}

            {isMobile && openGroup && (
              <Text className="settings-hub__mobile-note">
                Tap a setting above to open it.
              </Text>
            )}
          </main>
        </div>
      </PageShell>
    </AppLayout>
  );
}
