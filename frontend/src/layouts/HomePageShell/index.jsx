import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Flex, Typography, Grid, Card, Tooltip, Modal, Button } from "antd";
import {
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import Constants from "@constants";
import DashboardSearch from "@components/DashboardSearch";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";
import { useGetReportCapabilitiesQuery } from "@redux/api/reportApi";
import https from "@services/https";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const BRAND_COLOR = "var(--primary)";
const STATUS_GREEN = "#10b981";
const STATUS_RED = "#ef4444";
const CLOCK_IN_ENABLED = !!Constants.APP.FEATURES.CLOCK_IN_OUT;
const MODULE_COLORS = {
  "new-ticket": "#7c3aed",
  tickets: "#07899b",
  customers: "#d97706",
  users: "#00876c",
  "sla-reminders": "#b45309",
  reports: "#c45d00",
  branches: "#059669",
  settings: "#7c3aed",
  "end-of-day": "#7c3aed",
  "my-profile": "#4338ca",
};

export function HomePageShell({
  items,
  clockedIn = false,
  clockOutLoading = false,
  onClockOut,
  onLogout,
  role,
}) {
  const [modal, contextHolder] = Modal.useModal();
  const user = useSelector(state => state.auth.user);
  const [recoveryRequired, setRecoveryRequired] = useState(false);
  useEffect(() => {
    let active = true;
    if (user?.role === "ORG_ADMIN") void https.get("/auth/security/recovery")
      .then(r => { if (active) setRecoveryRequired(r.data.adminReminder && !r.data.verified); }).catch(() => {});
    return () => { active = false; };
  }, [user?.id, user?.role]);
  const canReadReports = user?.role === "ORG_ADMIN" && hasPermission(user, P.REPORTS_READ) && hasPlanFeature(user, "reports");
  const { data: capabilities } = useGetReportCapabilitiesQuery(undefined, { skip: !canReadReports });
  const screens = useBreakpoint();
  const navigate = useNavigate();

  const filteredItems = items ?? [];

  // Mobile: always 2 columns
  // Tablet (md): up to 2 columns
  // Desktop (xl): up to 3 columns
  const cols = screens.xl
    ? Math.min(filteredItems.length, 3)
    : screens.md
      ? Math.min(filteredItems.length, 2)
      : 2; // ← mobile always 2

  const handleCardClick = (item) => {
    if (item.key === "end-of-day") {
      modal.confirm({
        title: "Logout",
        icon: <ExclamationCircleOutlined />,
        content:
          CLOCK_IN_ENABLED && clockedIn
            ? "This will clock you out and log you out. Are you sure?"
            : "Are you sure you want to log out?",
        okText:
          CLOCK_IN_ENABLED && clockedIn ? "Clock Out & Logout" : "Logout",
        okButtonProps: { danger: true },
        cancelText: "Cancel",
        onOk: () => {
          if (CLOCK_IN_ENABLED && clockedIn && onClockOut) {
            onClockOut();
          } else if (onLogout) {
            onLogout();
          }
        },
      });
      return;
    }
    navigate(item.path);
  };

  const isMobile = !screens.md;

  return (
    <Flex
      vertical
      align="center"
      justify="flex-start"
      className="full-height home-page-shell"
      style={{
        position: "relative",
      }}
    >
      {contextHolder}
      {recoveryRequired && user?.role === "ORG_ADMIN" && <Card style={{ width: "min(92%, 680px)", margin: "16px auto" }}>
        <Flex align="center" justify="space-between" gap={12} wrap>
          <Text>Complete your account recovery setup to meet your organization’s security policy.</Text>
          <Button onClick={() => navigate("/super-admin/settings?section=recovery")}>Set recovery email</Button>
        </Flex>
      </Card>}

      {/* Top-right: clock status pill — only when clock-in feature is enabled */}
      {role !== "superadmin" && CLOCK_IN_ENABLED && (
        <div
          style={{
            position: "absolute",
            top: isMobile ? 28 : 24,
            right: isMobile ? 12 : 24,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Tooltip
            title={clockedIn ? "Currently clocked in" : "Not clocked in"}
          >
            <Flex
              align="center"
              gap={6}
              style={{
                background: clockedIn ? "#d1fae5" : "#fee2e2",
                border: `1px solid ${clockedIn ? "#6ee7b7" : "#fca5a5"}`,
                borderRadius: 20,
                padding: isMobile ? "3px 8px" : "4px 10px",
                cursor: "default",
              }}
            >
              <span
                style={{
                  width: isMobile ? 7 : 8,
                  height: isMobile ? 7 : 8,
                  borderRadius: "50%",
                  background: clockedIn ? STATUS_GREEN : STATUS_RED,
                  display: "inline-block",
                  boxShadow: `0 0 0 2px ${clockedIn ? "#a7f3d0" : "#fecaca"}`,
                }}
              />
              <Text
                style={{
                  fontSize: isMobile ? 11 : 12,
                  fontWeight: 600,
                  color: clockedIn ? "#065f46" : "#991b1b",
                }}
              >
                {clockedIn ? "Clocked In" : "Clocked Out"}
              </Text>
            </Flex>
          </Tooltip>
        </div>
      )}
      <div className="home-dashboard-content">
        <DashboardSearch user={user} capabilities={capabilities} />

        {filteredItems.length ? (
          <div
            className="home-module-grid"
            style={{
              gridTemplateColumns: `repeat(${cols}, ${isMobile ? "minmax(0, 1fr)" : "minmax(170px, 1fr)"})`,
              gap: isMobile ? 12 : screens.md ? 18 : 20,
            }}
          >
            {filteredItems.map((item) => (
              <MenuCard
                key={item.key}
                item={{ ...item, color: MODULE_COLORS[item.key] ?? item.color }}
                clockedIn={CLOCK_IN_ENABLED && clockedIn}
                clockFeatureEnabled={CLOCK_IN_ENABLED}
                clockOutLoading={clockOutLoading}
                onClick={() => handleCardClick(item)}
              />
            ))}
          </div>
        ) : (
          null
        )}
      </div>
    </Flex>
  );
}

function MenuCard({ item, onClick, clockedIn, clockOutLoading, clockFeatureEnabled }) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  // Smaller icon on mobile to fit 2-col layout
  const iconSize = isMobile ? 44 : 58;

  const isEndOfDay = item.key === "end-of-day";
  const showClockChrome = isEndOfDay && clockFeatureEnabled;
  const dotColor = clockedIn ? STATUS_GREEN : STATUS_RED;
  const dotGlow = clockedIn ? "#a7f3d0" : "#fecaca";

  return (
    <Card
      hoverable
      className="home-menu-card"
      onClick={onClick}
      style={{
        borderRadius: isMobile ? 16 : 20,
        textAlign: "center",
        border: showClockChrome
          ? `2px solid ${clockedIn ? STATUS_GREEN : STATUS_RED}33`
          : "1px solid rgba(255,255,255,0.12)",
        background: "rgba(255,255,255,0.11)",
        boxShadow: showClockChrome
          ? `0 10px 30px ${clockedIn ? STATUS_GREEN : STATUS_RED}22`
          : "0 18px 36px rgba(28, 4, 17, 0.18)",
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        height: "100%",
        position: "relative",
        opacity: isEndOfDay && clockOutLoading ? 0.7 : 1,
        pointerEvents: isEndOfDay && clockOutLoading ? "none" : "auto",
      }}
      styles={{
        body: {
          padding: isMobile
            ? "12px 8px"
            : screens.md
              ? "20px 16px"
              : "16px 12px",
          height: "100%",
          boxSizing: "border-box",
        },
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-6px)";
        e.currentTarget.style.boxShadow = showClockChrome
          ? `0 15px 35px ${clockedIn ? STATUS_GREEN : STATUS_RED}33`
          : "0 20px 40px rgba(28, 4, 17, 0.30)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = showClockChrome
          ? `0 10px 30px ${clockedIn ? STATUS_GREEN : STATUS_RED}22`
          : "0 18px 36px rgba(28, 4, 17, 0.18)";
      }}
    >
      {showClockChrome && (
        <Tooltip
          title={
            clockedIn
              ? "Clocked in — click to clock out"
              : "Not clocked in — click to logout"
          }
        >
          <span
            style={{
              position: "absolute",
              top: 10,
              right: 10,
              width: isMobile ? 9 : 12,
              height: isMobile ? 9 : 12,
              borderRadius: "50%",
              background: dotColor,
              boxShadow: `0 0 0 3px ${dotGlow}`,
              display: "inline-block",
              cursor: "pointer",
            }}
          />
        </Tooltip>
      )}

      <Flex
        vertical
        align="center"
        justify="center"
        gap={isMobile ? 10 : 16}
        style={{ height: "100%" }}
      >
        <Flex
          align="center"
          justify="center"
          style={{
            width: iconSize,
            height: iconSize,
            borderRadius: isMobile ? 12 : 14,
            background: showClockChrome
              ? clockedIn
                ? STATUS_GREEN
                : STATUS_RED
              : item.color || BRAND_COLOR,
            fontSize: isMobile ? 18 : 26,
            color: "#fff",
            flexShrink: 0,
            boxShadow: `0 8px 20px ${
              showClockChrome
                ? clockedIn
                  ? STATUS_GREEN
                  : STATUS_RED
                : item.color || BRAND_COLOR
            }44`,
          }}
        >
          {clockOutLoading && isEndOfDay ? (
            <ClockCircleOutlined spin />
          ) : (
            item.icon
          )}
        </Flex>

        <Flex vertical gap={isMobile ? 2 : 4} align="center">
          <Text
            strong
            style={{
              fontSize: isMobile ? 12 : 15,
              color: "#ffffff",
              display: "block",
              lineHeight: 1.2,
              // Prevent label overflow on small cards
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: "100%",
            }}
          >
            {item.label}
          </Text>
          {showClockChrome ? (
            <Text
              style={{
                fontSize: isMobile ? 10 : 12,
                color: clockedIn ? STATUS_GREEN : STATUS_RED,
                fontWeight: 500,
              }}
            >
              {clockedIn ? "Tap to clock out" : "Tap to logout"}
            </Text>
          ) : (
            item.desc && (
                <Text style={{ fontSize: isMobile ? 10 : 12, color: "rgba(255,255,255,0.72)" }}>
                {item.desc}
              </Text>
            )
          )}
        </Flex>
      </Flex>
    </Card>
  );
}
