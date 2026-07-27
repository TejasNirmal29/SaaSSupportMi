import { useNavigate } from "react-router-dom";
import { Flex, Typography, Grid, Card, Tooltip, Modal } from "antd";
import {
  ClockCircleOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";
import Constants from "@constants";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const BRAND_COLOR = "var(--primary)";
const GOLD = "var(--gold)";
const STATUS_GREEN = "#10b981";
const STATUS_RED = "#ef4444";
const CLOCK_IN_ENABLED = !!Constants.APP.FEATURES.CLOCK_IN_OUT;

export function HomePageShell({
  items,
  clockedIn = false,
  clockOutLoading = false,
  onClockOut,
  onLogout,
  role,
}) {
  const [modal, contextHolder] = Modal.useModal();
  const screens = useBreakpoint();
  const navigate = useNavigate();

  const count = items?.length || 0;

  // Mobile: always 2 columns
  // Tablet (md): up to 2 columns
  // Desktop (xl): up to 3 columns
  const cols = screens.xl
    ? Math.min(count, 3)
    : screens.md
      ? Math.min(count, 2)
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
      justify="center"
      className="full-height"
      style={{
        padding: isMobile ? "56px 16px 40px" : "",
        position: "relative",
      }}
    >
      {contextHolder}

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
      {/* Card grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${cols}, ${isMobile ? "1fr" : "minmax(170px, 200px)"})`,
          gap: isMobile ? 12 : screens.md ? 32 : 20,
          justifyContent: "center",
          alignContent: "center",
          width: "100%",
          maxWidth: isMobile ? "100%" : "unset",
        }}
      >
        {items.map((item) => (
          <MenuCard
            key={item.key}
            item={item}
            clockedIn={CLOCK_IN_ENABLED && clockedIn}
            clockFeatureEnabled={CLOCK_IN_ENABLED}
            clockOutLoading={clockOutLoading}
            onClick={() => handleCardClick(item)}
          />
        ))}
      </div>

      {/* Powered by */}
      <div
        style={{
          position: "absolute",
          bottom: isMobile ? 12 : 24,
          right: isMobile ? 12 : 24,
        }}
      >
        <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.65)" }}>
          Powered by{" "}
          <span style={{ fontWeight: 600, color: GOLD }}>Iravya</span>
        </Text>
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
          : "none",
        background: "#fff",
        boxShadow: showClockChrome
          ? `0 10px 30px ${clockedIn ? STATUS_GREEN : STATUS_RED}22`
          : "0 10px 30px rgba(0,0,0,0.15)",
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
          : "0 15px 35px rgba(0,0,0,0.25)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = showClockChrome
          ? `0 10px 30px ${clockedIn ? STATUS_GREEN : STATUS_RED}22`
          : "0 10px 30px rgba(0,0,0,0.15)";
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
              color: "#1a1a1a",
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
              <Text style={{ fontSize: isMobile ? 10 : 12, color: "#888" }}>
                {item.desc}
              </Text>
            )
          )}
        </Flex>
      </Flex>
    </Card>
  );
}
