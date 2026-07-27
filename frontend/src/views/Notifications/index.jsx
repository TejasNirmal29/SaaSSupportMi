// src/components/NotificationBell/index.jsx

import {
  memo,
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
} from "react";
import {
  Button,
  Spin,
  Empty,
  Typography,
  Flex,
  Segmented,
  Grid,
  Tooltip,
  Badge,
} from "antd";
import {
  BellOutlined,
  LoadingOutlined,
  CheckOutlined,
  WarningOutlined,
  PlusCircleOutlined,
  UserOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  useGetNotificationsQuery,
  useMarkAsReadMutation,
  useMarkAllAsReadMutation,
} from "@redux/api/notificationApi";
import { useUnreadCount } from "@utils/useUnreadCount";
import { useNotifier } from "@components/NotificationProvider";

const { Text } = Typography;
const { useBreakpoint } = Grid;

// ─── Role-aware navigation ────────────────────────────────────────────────────
const ENTITY_PATHS = {
  ORG_ADMIN: {
    Ticket: (id) => `/super-admin/tickets/${id}`,
    Enquiry: (id) => `/super-admin/enquiry/${id}`,
  },
  EMPLOYEE: { Ticket: (id) => `/agent/tickets/${id}` },
};
function getEntityPath(role, entityType, entityId) {
  if (!entityId || !entityType) return null;
  return ENTITY_PATHS[role]?.[entityType]?.(entityId) ?? null;
}

// ─── Type metadata ────────────────────────────────────────────────────────────
const BASE_META = {
  TICKET_CREATED: {
    color: "#185FA5",
    bg: "#E6F1FB",
    tagBg: "#B5D4F4",
    tagColor: "#0C447C",
    label: "New ticket",
    icon: <PlusCircleOutlined />,
  },
  TICKET_CLOSED: {
    color: "#3B6D11",
    bg: "#EAF3DE",
    tagBg: "#C0DD97",
    tagColor: "#27500A",
    label: "Resolved",
    icon: <CheckOutlined />,
  },
  USER_ASSIGNED: {
    color: "#534AB7",
    bg: "#EEEDFE",
    tagBg: "#CECBF6",
    tagColor: "#3C3489",
    label: "Assigned",
    icon: <UserOutlined />,
  },
};
// Legacy notification type alias
BASE_META.TECHNICIAN_ASSIGNED = BASE_META.USER_ASSIGNED;
function getTypeMeta(type, title = "") {
  if (type === "TICKET_ESCALATION") {
    if (title.includes("48"))
      return {
        color: "#A32D2D",
        bg: "#FCEBEB",
        tagBg: "#F7C1C1",
        tagColor: "#791F1F",
        label: "Critical",
        icon: <WarningOutlined />,
      };
    if (title.includes("24"))
      return {
        color: "#854F0B",
        bg: "#FAEEDA",
        tagBg: "#FAC775",
        tagColor: "#633806",
        label: "High priority",
        icon: <WarningOutlined />,
      };
    return {
      color: "#185FA5",
      bg: "#E6F1FB",
      tagBg: "#B5D4F4",
      tagColor: "#0C447C",
      label: "Escalation",
      icon: <WarningOutlined />,
    };
  }
  return (
    BASE_META[type] ?? {
      color: "#5F5E5A",
      bg: "#F1EFE8",
      tagBg: "#D3D1C7",
      tagColor: "#444441",
      label: "Update",
      icon: <ClockCircleOutlined />,
    }
  );
}

function formatTime(iso) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Yesterday" : `${d}d ago`;
}

// ─── Notification Row ─────────────────────────────────────────────────────────
const NotificationRow = memo(({ item, onRead, onOpen, isMobile }) => {
  const m = getTypeMeta(item.type, item.title);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => e.key === "Enter" && onOpen(item)}
      style={{
        display: "flex",
        gap: 12,
        padding: isMobile ? "12px 14px" : "13px 18px",
        background: item.isRead
          ? "transparent"
          : "var(--color-background-info)",
        borderBottom: "0.5px solid var(--color-border-tertiary)",
        cursor: "pointer",
        alignItems: "flex-start",
        transition: "background .12s",
      }}
      className="nb-row"
    >
      {/* Icon */}
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: "50%",
          flexShrink: 0,
          background: m.bg,
          color: m.color,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 14,
        }}
      >
        {m.icon}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <Flex justify="space-between" align="flex-start" gap={8}>
          <Text
            style={{
              fontSize: 13,
              lineHeight: "1.3",
              flex: 1,
              minWidth: 0,
              color: "var(--color-text-primary)",
              fontWeight: item.isRead ? 400 : 500,
            }}
          >
            {item.title}
          </Text>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <Text
              style={{
                fontSize: 10,
                color: "var(--color-text-tertiary)",
                display: "block",
                whiteSpace: "nowrap",
              }}
            >
              {formatTime(item.createdAt)}
            </Text>
            {!item.isRead && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginTop: 4,
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "#378ADD",
                    display: "inline-block",
                  }}
                />
              </div>
            )}
          </div>
        </Flex>

        {/* Type + entity tag */}
        <Flex
          align="center"
          gap={5}
          style={{ margin: "4px 0 5px", flexWrap: "wrap" }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: m.color,
              flexShrink: 0,
              display: "inline-block",
            }}
          />
          <Text style={{ fontSize: 10, color: m.color, fontWeight: 500 }}>
            {m.label}
          </Text>
          {item.entityType && (
            <span
              style={{
                fontSize: 10,
                padding: "1px 6px",
                height: "20px",
                borderRadius: 99,
                background: m.tagBg,
                color: m.tagColor,
                fontWeight: 500,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              {item.entityType}
            </span>
          )}
        </Flex>

        {/* Body */}
        <Text
          style={{
            fontSize: 12,
            color: "var(--color-text-secondary)",
            lineHeight: "1.45",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {item.body}
        </Text>

        {!item.isRead && (
          <Button
            type="link"
            size="small"
            style={{
              padding: 0,
              fontSize: 10,
              height: "auto",
              marginTop: 5,
              display: "block",
              textAlign: "right",
              width: "100%",
            }}
            onClick={(e) => {
              e.stopPropagation();
              onRead(item.id);
            }}
          >
            Mark as read
          </Button>
        )}
      </div>
    </div>
  );
});
NotificationRow.displayName = "NotificationRow";

// ─── Panel ────────────────────────────────────────────────────────────────────
// CHANGE: All state (page, filter, items) removed from here and received via props
// so state is never lost when the panel hides/shows between navigations.
const NotificationPanel = memo(
  ({
    unreadCount,
    role,
    onNavigate,
    // lifted state props
    page,
    setPage,
    filter,
    setFilter,
    items,
    setItems,
  }) => {
    const screens = useBreakpoint();
    const isMobile = !screens.md;

    const { data, isLoading, isFetching } = useGetNotificationsQuery({
      page,
      limit: 15,
    });
      const notify = useNotifier();
    const [markAsRead] = useMarkAsReadMutation();
    const [markAll] = useMarkAllAsReadMutation();

    const incoming = Array.isArray(data?.data) ? data.data : [];
    const meta = data?.meta;
    const hasMore = meta?.hasMore ?? false;

    useEffect(() => {
      if (page === 1) {
        setItems(incoming);
        return;
      }
      setItems((prev) => {
        const safe = Array.isArray(prev) ? prev : [];
        const seen = new Set(safe.map((n) => n.id));
        return [...safe, ...incoming.filter((n) => !seen.has(n.id))];
      });
    }, [data, page]);

    // CHANGE: setFilter now also resets page to 1 — both setters come from props
    const handleFilterChange = useCallback(
      (v) => {
        setFilter(v);
        setPage(1);
      },
      [setFilter, setPage],
    );

    const visibleItems = useMemo(() => {
      const safe = Array.isArray(items) ? items : [];
      if (filter === "unread") return safe.filter((n) => !n.isRead);
      if (filter === "read") return safe.filter((n) => n.isRead);
      return safe;
    }, [items, filter]);

    const handleMarkAsRead = useCallback(
      async (id) => {
        try {
          await markAsRead([id]).unwrap();
          setItems((prev) =>
            (Array.isArray(prev) ? prev : []).map((n) =>
              n.id === id ? { ...n, isRead: true } : n,
            ),
          );
        } catch {
          notify("error", { message: "Failed to mark notification as read" });
        }
      },
      [markAsRead],
    );

    const handleMarkAll = useCallback(async () => {
      try {
        await markAll().unwrap();
        setItems((prev) =>
          (Array.isArray(prev) ? prev : []).map((n) => ({
            ...n,
            isRead: true,
          })),
        );
        notify("success", { message: "All notifications marked as read" });
      } catch {
        notify("error", { message: "Could not mark all as read" });
      }
    }, [markAll]);

    const handleOpen = useCallback(
      (item) => {
        if (!item.isRead) handleMarkAsRead(item.id);
        const path = getEntityPath(role, item.entityType, item.entityId);
        if (path) onNavigate(path);
      },
      [handleMarkAsRead, onNavigate, role],
    );

    return (
      <div
        style={{
          width: isMobile ? "min(95vw, 380px)" : 380,
          background: "#ffff",
          borderRadius: "var(--border-radius-lg)",
          border: "0.5px solid var(--color-border-tertiary)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: isMobile ? "72vh" : 520,
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: isMobile ? "14px 14px 10px" : "16px 18px 12px",
            borderBottom: "0.5px solid var(--color-border-tertiary)",
            flexShrink: 0,
          }}
        >
          <Flex
            justify="space-between"
            align="center"
            style={{ marginBottom: 12 }}
          >
            <Flex align="center" gap={8}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: 500,
                  color: "var(--color-text-primary)",
                }}
              >
                Notifications
              </Text>
              {unreadCount > 0 && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 500,
                    padding: "2px 7px",
                    borderRadius: 99,
                    background: "var(--color-background-info)",
                    color: "var(--color-text-info)",
                  }}
                >
                  {unreadCount} unread
                </span>
              )}
            </Flex>
            {unreadCount > 0 && (
              <Button
                type="link"
                size="small"
                onClick={handleMarkAll}
                style={{ padding: 0, fontSize: 12 }}
              >
                Mark all read
              </Button>
            )}
          </Flex>

          <Flex justify="space-between" align="center">
            <Segmented
              size="small"
              value={filter}
              onChange={handleFilterChange}
              options={[
                { label: "All", value: "all" },
                { label: "Unread", value: "unread" },
                { label: "Read", value: "read" },
              ]}
            />
            <Text style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>
              {meta?.total ?? items.length} total
            </Text>
          </Flex>
        </div>

        {/* Body */}
        <div
          className="nb-scroll"
          style={{ flex: 1, overflowY: "auto", minHeight: 0 }}
        >
          {isLoading ? (
            <Flex justify="center" align="center" style={{ padding: 48 }}>
              <Spin indicator={<LoadingOutlined style={{ fontSize: 20 }} />} />
            </Flex>
          ) : visibleItems.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <Text
                  style={{ fontSize: 13, color: "var(--color-text-tertiary)" }}
                >
                  {filter === "unread" ? "All caught up" : "No notifications"}
                </Text>
              }
              style={{ padding: "40px 20px" }}
            />
          ) : (
            <>
              {visibleItems.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  onRead={handleMarkAsRead}
                  onOpen={handleOpen}
                  isMobile={isMobile}
                />
              ))}
              {hasMore && (
                <div
                  style={{
                    padding: "12px",
                    textAlign: "center",
                    borderTop: "0.5px solid var(--color-border-tertiary)",
                  }}
                >
                  <Button
                    size="small"
                    loading={isFetching}
                    onClick={() => setPage((p) => p + 1)}
                    style={{
                      borderRadius: 99,
                      fontSize: 12,
                      padding: "4px 16px",
                    }}
                  >
                    Load more
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  },
);
NotificationPanel.displayName = "NotificationPanel";

// ─── Bell ────────────────────────────────────────────────────────────────────
const NotificationBell = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const role = useSelector((state) => state.auth?.user?.role ?? "ORG_ADMIN");

  // CHANGE: page, filter, items lifted up from NotificationPanel into here.
  // This means navigating away (which closes the panel) no longer wipes these values.
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState([]);

  const { data: countData } = useUnreadCount();
  const unreadCount = countData?.count ?? 0;

  useEffect(() => {
    const onOut = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOut);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOut);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const handleNavigate = useCallback(
    (path) => {
      setOpen(false);
      navigate(path);
    },
    [navigate],
  );

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <style>{`
        .nb-scroll::-webkit-scrollbar{width:3px}
        .nb-scroll::-webkit-scrollbar-thumb{background:var(--color-border-tertiary);border-radius:3px}
        .nb-row:hover{background:var(--color-background-secondary)!important}
        .nb-row:focus-visible{outline:2px solid #378ADD;outline-offset:-2px}
        @keyframes nb-pop{from{opacity:0;transform:scale(.96) translateY(-5px)}to{opacity:1;transform:scale(1) translateY(0)}}
      `}</style>

      <Tooltip title="Notifications" placement="bottom">
        <Badge
          count={unreadCount}
          size="small"
          offset={[-3, 4]}
          style={{ backgroundColor: "#E24B4A" }}
        >
          <Button
            type="text"
            shape="circle"
            aria-label="Open notifications"
            icon={<BellOutlined style={{ fontSize: 18 }} />}
            onClick={() => setOpen((v) => !v)}
            style={{
              width: 40,
              height: 40,
              background: open ? "var(--color-background-info)" : "transparent",
              border:
                "0.5px solid " +
                (open ? "var(--color-border-info)" : "transparent"),
              transition: "all .15s",
            }}
          />
        </Badge>
      </Tooltip>

      {/*
        CHANGE: Panel is now ALWAYS in the DOM — never conditionally mounted.
        Instead of {open && <Panel/>} which destroys state on close, we use
        visibility + pointerEvents + opacity to show/hide it visually.
        The panel component stays mounted and holds scroll position and loaded data.
      */}
      <div
        role="dialog"
        aria-label="Notifications"
        aria-hidden={!open}
        style={{
          position: isMobile ? "fixed" : "absolute",
          top: isMobile ? 60 : 48,
          right: isMobile ? 8 : 0,
          zIndex: 1050,
          // CHANGE: visibility/opacity/pointerEvents instead of conditional render
          visibility: open ? "visible" : "hidden",
          opacity: open ? 1 : 0,
          pointerEvents: open ? "auto" : "none",
          animation: open
            ? "nb-pop .18s cubic-bezier(.34,1.56,.64,1) both"
            : "none",
          transition: "opacity .15s, visibility .15s",
        }}
      >
        <NotificationPanel
          unreadCount={unreadCount}
          role={role}
          onNavigate={handleNavigate}
          // CHANGE: pass all lifted state down as props
          page={page}
          setPage={setPage}
          filter={filter}
          setFilter={setFilter}
          items={items}
          setItems={setItems}
        />
      </div>
    </div>
  );
};

export default memo(NotificationBell);
