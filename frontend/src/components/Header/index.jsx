import { memo, useState, useCallback } from "react";
import {
  Layout,
  Flex,
  Typography,
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Menu,
} from "antd";
import {
  MenuOutlined,
  LogoutOutlined,
  UserOutlined,
  SettingOutlined,
  HomeOutlined,
} from "@ant-design/icons";
import { useNavigate, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { NAV_CONFIG, getVisibleNavItems } from "@components/NavigationConfig";
import Logo from "@components/Logo";
import BranchSwitcher from "@components/BranchSwitcher";
import { portalSectionForRole } from "@helpers/permissions";
import Constants from "@constants";

// CHANGE: was React.lazy(() => import("@views/Notifications"))
// React.lazy causes the bell to suspend and fully remount on every navigation,
// which destroyed the unread count each time the route changed.
// A normal import keeps the component alive for the lifetime of AppHeader.
import NotificationBell from "@views/Notifications";

const { Header } = Layout;
const { Text, Title } = Typography;
const { useBreakpoint } = Grid;

const BRAND = "#701a40";
const GOLD = "#f5b041";

const AppHeader = ({ home = false }) => {
  const { user } = useSelector((state) => state.auth);
  const screens = useBreakpoint();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isMobile = !screens.md;
  const headerHeight = home ? (isMobile ? 72 : 68) : isMobile ? 72 : 64;

  // Nav section follows authenticated role — never the URL alone
  const role =
    portalSectionForRole(user?.role) ||
    (location.pathname.startsWith("/platform")
      ? "platform"
      : location.pathname.startsWith("/super-admin")
        ? "superadmin"
        : "agent");
  const config = NAV_CONFIG[role];
  const navItems = getVisibleNavItems(role, user);
  const displayRole = config?.label || "Portal";
  const displayName = user?.name || "User";

  const handleLogout = useCallback(() => {
    navigate("/auth/logout");
  }, [navigate]);

  const isSuperAdmin = role === "superadmin";
  const isPlatform = role === "platform";
  const showBranchSwitcher = !isPlatform;
  const profilePath = isPlatform
    ? null
    : isSuperAdmin
      ? "/super-admin/profile"
      : "/agent/profile";
  const settingsPath = isSuperAdmin
    ? Constants.Paths.ADMIN_SETTINGS
    : null;

  const userDropdown = {
    items: [
      ...(profilePath
        ? [
            {
              key: "profile",
              icon: <UserOutlined />,
              label: "My Profile",
              onClick: () => navigate(profilePath),
            },
          ]
        : []),
      ...(settingsPath
        ? [
            {
              key: "settings",
              icon: <SettingOutlined />,
              label: "Settings",
              onClick: () => navigate(settingsPath),
            },
          ]
        : [
            {
              key: "change-password",
              icon: <SettingOutlined />,
              label: "Change Password",
              onClick: () => navigate("/auth/change-password"),
            },
          ]),
      { type: "divider" },
      {
        key: "logout",
        icon: <LogoutOutlined />,
        label: "Logout",
        danger: true,
        onClick: handleLogout,
      },
    ],
  };

  return (
    <>
      <Header
        className={`app-header${home ? " app-header--home" : ""}`}
        style={{
          backgroundColor: home ? BRAND : "#ffffff",
          boxShadow: home ? "0 8px 24px rgba(35, 4, 20, 0.16)" : "0 2px 8px rgba(0, 0, 0, 0.08)",
          padding: "0 24px",
          height: headerHeight,
          lineHeight: `${headerHeight}px`,
        }}
      >
        <Flex align="center" gap={isMobile ? 10 : 16} style={{ minWidth: 0 }}>
          <Flex
            align="center"
            gap={isMobile ? 8 : 12}
            style={{ cursor: "pointer", flexShrink: 0 }}
            onClick={() => navigate(config?.homePath || "/")}
          >
            {home ? (
              <>
                <span className="app-header-home__mark" aria-hidden="true">
                  <Logo size="small" className="app-header-home__logo" />
                </span>
                <span className="app-header-home__brand">
                  <strong>Support MI</strong>
                  <small>Powered by <b>Iravya</b></small>
                </span>
              </>
            ) : (
              <Logo size="large" />
            )}
          </Flex>

          {showBranchSwitcher && (!home || !isMobile) ? (
            <BranchSwitcher
              style={
                isMobile
                  ? { minWidth: 120, maxWidth: 150 }
                  : { minWidth: 170, maxWidth: 240 }
              }
            />
          ) : null}
        </Flex>

        {/* Right Section */}
        <Flex align="center" gap={isMobile ? 10 : 16}>
          <NotificationBell />

          {isSuperAdmin && !home && (
            <Button
              type="text"
              aria-label="Settings"
              icon={
                <SettingOutlined
                  style={{ fontSize: isMobile ? 18 : 20, color: BRAND }}
                />
              }
              onClick={() => navigate(Constants.Paths.ADMIN_SETTINGS)}
            />
          )}

          {screens.md && (
            <Flex vertical align="flex-end" style={{ marginRight: 8 }}>
              <Text
                style={{
                  color: home ? "#ffffff" : BRAND,
                  fontWeight: 600,
                  fontSize: 14,
                  fontFamily: "Times New Roman, serif",
                }}
              >
                {displayName}
              </Text>
              {home && (
                <Text className="app-header-home__org">
                  {user?.organization?.name || user?.organizationName || displayRole}
                </Text>
              )}
            </Flex>
          )}

          <Dropdown menu={userDropdown} placement="bottomRight">
            <Avatar
              size={isMobile ? 34 : 40}
              style={{
                background: home ? "#f59e0b" : GOLD,
                color: BRAND,
                fontWeight: 800,
                cursor: "pointer",
                border: `2px solid ${home ? "#fbbf24" : BRAND}`,
              }}
            >
              {home
                ? displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()
                : displayName[0].toUpperCase()}
            </Avatar>
          </Dropdown>

          {!screens.lg && (
            <Button
              type="text"
              icon={
                <MenuOutlined
                  style={{ fontSize: isMobile ? 20 : 22, color: BRAND }}
                />
              }
              onClick={() => setMobileOpen(true)}
            />
          )}
        </Flex>
      </Header>

      {/* Mobile Drawer */}
      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title={
          <Text strong style={{ color: BRAND }}>
            Navigation
          </Text>
        }
        placement="left"
        width={280}
        styles={{
          header: { borderBottom: `2px solid ${GOLD}` },
          body: { padding: 0 },
        }}
      >
        <div
          style={{
            padding: "24px 16px",
            background: `linear-gradient(to bottom, ${BRAND}10, transparent)`,
          }}
        >
          <Title level={5} style={{ margin: 0 }}>
            {displayName}
          </Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {displayRole}
          </Text>
          {showBranchSwitcher ? (
            <div style={{ marginTop: 14 }}>
              <Text
                type="secondary"
                style={{ fontSize: 11, display: "block", marginBottom: 6 }}
              >
                Branch
              </Text>
              <BranchSwitcher placement="drawer" />
            </div>
          ) : null}
        </div>

        <Menu
          mode="inline"
          selectedKeys={[location.pathname]}
          style={{ border: "none" }}
          onClick={({ key }) => {
            navigate(key);
            setMobileOpen(false);
          }}
          items={[
            {
              key: config?.homePath || "/",
              icon: <HomeOutlined />,
              label: "Dashboard",
            },
            ...(navItems
              ?.filter((item) => item.path)
              ?.map((item) => ({
              key: item.path,
              icon: item.icon,
              label: item.label,
            })) || []),
          ]}
        />

        <div style={{ padding: "16px", marginTop: "auto" }}>
          <Button
            danger
            block
            type="primary"
            icon={<LogoutOutlined />}
            onClick={handleLogout}
            style={{
              background: BRAND,
              borderColor: BRAND,
              borderRadius: 8,
              height: 42,
            }}
          >
            Logout
          </Button>
        </div>
      </Drawer>

      {/* Top Spacer */}
      <div style={{ height: headerHeight }} />
    </>
  );
};

export default memo(AppHeader);
