import SettingsSection from "./SettingsSection";
import "./settingsHub.css";
import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { Grid } from "antd";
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

function SettingRow({ item, onClick, active }) {
  return (
    <button className={`settings-hub__row${active ? " is-selected" : ""}`} type="button" onClick={onClick} aria-current={active ? "page" : undefined}>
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
  const navigationRef = useRef(null);
  const pinnedGroup = useRef(null);
  const hoverTimerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const clearHoverTimers = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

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
  const activeGroup = GROUPS.find(group =>
    groupItems[group.key].some(item => item.key === section)
  )?.key || (employee ? "account" : "organization");

  const closeGroup = () => {
    clearHoverTimers();
    pinnedGroup.current = null;
    setOpenGroup(null);
  };

  const openGroupAt = (target, groupKey) => {
    const anchor = target.getBoundingClientRect();
    const navigation = navigationRef.current?.getBoundingClientRect();
    const count = groupItems[groupKey].length + (groupKey === "organization" ? 1 : 0);
    const height = Math.min(560, window.innerHeight - 32, count * 48 + 20);
    const width = Math.min(300, window.innerWidth - 32);
    const right = navigation?.right ?? anchor.right;
    const left = right + width + 12 <= window.innerWidth ? right - 1 : Math.max(12, anchor.left - width);
    setSubmenuPosition({
      top: Math.max(12, Math.min(anchor.top, window.innerHeight - height - 12)),
      left,
    });
    setOpenGroup(groupKey);
  };

  useEffect(() => {
    if (!openGroup) return;
    const onOutside = (event) => {
      if (!navigationRef.current?.contains(event.target)) {
        pinnedGroup.current = null;
        setOpenGroup(null);
      }
    };
    const onViewportChange = (event) => {
      if (event.type === "scroll" && event.target instanceof Element && event.target.closest(".settings-hub__submenu")) return;
      pinnedGroup.current = null;
      setOpenGroup(null);
    };
    document.addEventListener("pointerdown", onOutside);
    window.addEventListener("resize", onViewportChange);
    if (screens.md) window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("resize", onViewportChange);
      if (screens.md) window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [openGroup, screens.md]);

  useEffect(() => {
    if (section === "usage") {
      document.querySelector(".settings-hub__usage")?.scrollIntoView({ block: "start" });
    }
  }, [section]);

  const selectSetting = (item) => {
    closeGroup();
    if (item.key === "usage") {
      setParams({ section: "usage" });
      return;
    }
    if (item.path) navigate(item.path);
    else {
      setParams({ section: item.key });
      if (!screens.md) {
        requestAnimationFrame(() => document.querySelector(".settings-hub__content")?.scrollIntoView({ block: "start" }));
      }
    }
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
            ref={navigationRef}
            className="settings-hub__navigation"
            aria-label="Settings groups"
            onKeyDown={(event) => {
              if (event.key === "Escape" && openGroup) {
                const button = navigationRef.current?.querySelector(`[data-group="${openGroup}"]`);
                closeGroup();
                button?.focus();
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) closeGroup();
            }}
          >
            {GROUPS.filter(group => !employee || group.key !== "organization").map((group) => (
              <div
                key={group.key}
                className="settings-hub__group-wrap"
                onMouseEnter={() => {
                  if (closeTimerRef.current) {
                    clearTimeout(closeTimerRef.current);
                    closeTimerRef.current = null;
                  }
                }}
                onMouseLeave={() => {
                  if (hoverTimerRef.current) {
                    clearTimeout(hoverTimerRef.current);
                    hoverTimerRef.current = null;
                  }
                  if (pinnedGroup.current !== group.key && openGroup === group.key) {
                    closeTimerRef.current = setTimeout(() => {
                      setOpenGroup((prev) => (prev === group.key ? null : prev));
                    }, 180);
                  }
                }}
              >
                <button
                  type="button"
                  data-group={group.key}
                  className={`settings-hub__group${activeGroup === group.key ? " is-active" : ""}${openGroup === group.key ? " is-open" : ""}`}
                  aria-expanded={openGroup === group.key}
                  aria-controls={openGroup === group.key ? `settings-group-${group.key}` : undefined}
                  onMouseEnter={(event) => {
                    if (screens.md && !window.matchMedia?.("(hover: none)").matches && pinnedGroup.current !== group.key) {
                      const target = event.currentTarget;
                      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
                      hoverTimerRef.current = setTimeout(() => {
                        pinnedGroup.current = null;
                        openGroupAt(target, group.key);
                      }, openGroup && openGroup !== group.key ? 120 : 0);
                    }
                  }}
                  onClick={(event) => {
                    if (pinnedGroup.current === group.key) {
                      closeGroup();
                    } else {
                      pinnedGroup.current = group.key;
                      openGroupAt(event.currentTarget, group.key);
                    }
                  }}
                >
                  <span>{group.label}</span>
                  <ArrowRightOutlined aria-hidden="true" />
                </button>
                {openGroup === group.key && (
                  <div
                    id={`settings-group-${group.key}`}
                    className="settings-hub__submenu"
                    style={screens.md ? { top: `${submenuPosition.top}px`, left: `${submenuPosition.left}px` } : undefined}
                    aria-label={`${group.label} settings`}
                  >
                    {groupItems[group.key].map((item) => (
                      <SettingRow key={item.key} item={item} active={section === item.key} onClick={() => selectSetting(item)} />
                    ))}
                    {group.key === "organization" && (
                      <SettingRow
                        item={{ key: "usage", label: "Plan & usage", icon: <CloudOutlined /> }}
                        active={section === "usage"}
                        onClick={() => selectSetting({ key: "usage" })}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </nav>

          <main className="settings-hub__content">
            {["feedback", "videos", "faq", "expert", "mfa", "devices", "recovery"].includes(section) ?
              <SettingsSection key={section} section={section} /> :
            <div className="settings-hub__organization">
              <p className="settings-hub__intro">Manage your subscription, organization access, ticket workflows, and usage.</p>
              <section className="settings-hub__usage">
                <PlanUsageCard />
              </section>
            </div>}
          </main>
        </div>
      </PageShell>
    </AppLayout>
  );
}
