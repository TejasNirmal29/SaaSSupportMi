import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Badge, Button, Segmented, Spin } from "antd";
import { BellOutlined, CheckCircleOutlined, ClockCircleOutlined, FileTextOutlined,
  PlusCircleOutlined, TeamOutlined, WarningOutlined, MessageOutlined, CreditCardOutlined,
  SolutionOutlined, CloseOutlined } from "@ant-design/icons";
import { useGetNotificationsQuery, useMarkAsReadMutation, useMarkAllAsReadMutation } from "@redux/api/notificationApi";
import { useUnreadCount } from "@utils/useUnreadCount";
import { useNotifier } from "@components/NotificationProvider";
import { notificationKinds, notificationPath } from "./notificationPresentation";
import "./notifications.css";

const icons = { new: PlusCircleOutlined, success: CheckCircleOutlined, assigned: TeamOutlined,
  warning: WarningOutlined, update: FileTextOutlined };
function dateLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function Panel({ user, count, close, position, panelRef }) {
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState({});
  const { currentData, isFetching, isError, refetch } = useGetNotificationsQuery(
    { page, limit: 15, filter }, { refetchOnMountOrArgChange: true, refetchOnFocus: true, pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const [markRead, { isLoading: marking }] = useMarkAsReadMutation();
  const [markAll, { isLoading: markingAll }] = useMarkAllAsReadMutation();
  const navigate = useNavigate();
  const notify = useNotifier();
  useEffect(() => { panelRef.current?.focus(); }, [panelRef]);
  useEffect(() => {
    if (currentData) setPages((old) => old[page] === currentData.data ? old : { ...old, [page]: currentData.data });
  }, [currentData, page]);
  const items = useMemo(() => {
    const seen = new Set();
    return Object.keys(pages).sort((a, b) => Number(a) - Number(b)).flatMap((key) => pages[key])
      .filter((item) => !seen.has(item.id) && seen.add(item.id));
  }, [pages]);
  const reset = (nextFilter = filter) => { setPages({}); setPage(1); setFilter(nextFilter); };
  const read = async (id) => {
    try {
      await markRead([id]).unwrap();
      reset();
      if (page === 1) { const result = await refetch(); if (result.data) setPages({ 1: result.data.data }); }
      return true;
    } catch { notify("error", { message: "Could not mark notification as read" }); return false; }
  };
  const readAll = async () => {
    try {
      await markAll().unwrap();
      reset();
      if (page === 1) { const result = await refetch(); if (result.data) setPages({ 1: result.data.data }); }
      notify("success", { message: "All notifications marked as read" });
    } catch { notify("error", { message: "Could not mark notifications as read" }); }
  };
  const openItem = async (item, path) => {
    if (!item.isRead) await read(item.id);
    close();
    navigate(path);
  };
  return createPortal(
    <section className="mi-notifications" role="dialog" aria-label="Notifications" tabIndex={-1} ref={panelRef} style={position}>
      <header className="mi-notifications__header">
        <div className="mi-notifications__heading">
          <h2>Notifications</h2>
          <button className="mi-notifications__close" aria-label="Close notifications" onClick={close}><CloseOutlined /></button>
        </div>
        <div className="mi-notifications__tools">
          <Segmented size="small" value={filter} onChange={reset}
            options={[{ label: "All", value: "all" }, { label: "Unread", value: "unread" }, { label: "Read", value: "read" }]} />
          {count > 0 && <Button type="link" size="small" loading={markingAll} onClick={readAll}>Mark all read</Button>}
        </div>
      </header>
      <div className="mi-notifications__list" aria-busy={isFetching}>
        {isFetching && !items.length ? <div className="mi-notifications__state"><Spin /> Loading notifications</div> :
          isError ? <div className="mi-notifications__state">Could not load notifications. <Button onClick={refetch}>Retry</Button></div> :
          !items.length ? <div className="mi-notifications__state">{filter === "unread" ? "You’re all caught up." : "No notifications yet."}</div> :
          items.map((item) => {
            const [label, tone] = notificationKinds[item.type] ?? ["Update", "update"];
            const Icon = item.type === "TICKET_COMMENT" ? MessageOutlined :
              item.type === "SUBSCRIPTION_EXPIRING" ? CreditCardOutlined :
              item.type === "ENTERPRISE_QUOTE_REQUEST" ? SolutionOutlined :
              item.type === "SLA_REMINDER" ? ClockCircleOutlined : icons[tone];
            const path = notificationPath(user, item);
            const content = <><span className={`mi-notifications__icon mi-notifications__icon--${tone}`}><Icon /></span>
              <span className="mi-notifications__content">
                <span className="mi-notifications__title">{item.title || label}</span>
                <span className="mi-notifications__body">{item.body || "Open for more details."}</span>
                <span className="mi-notifications__meta"><span className="mi-notifications__tag">{label}</span>
                  <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>{dateLabel(item.createdAt)}</time>
                  <span className={!item.isRead ? "mi-notifications__unread" : ""}>{item.isRead ? "Read" : "Unread"}</span></span>
              </span></>;
            return <article key={item.id} className={`mi-notifications__row ${!item.isRead ? "is-unread" : ""}`}>
              {path ? <button className="mi-notifications__item" onClick={() => openItem(item, path)}>{content}</button> :
                <div className="mi-notifications__item">{content}</div>}
              {!item.isRead && <button className="mi-notifications__read" disabled={marking} onClick={() => read(item.id)}>Mark read</button>}
            </article>;
          })}
        {!isError && currentData?.meta?.hasMore && <div className="mi-notifications__more">
          <Button loading={isFetching} onClick={() => setPage((p) => p + 1)}>Load more</Button>
        </div>}
      </div>
    </section>, document.body);
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({});
  const bell = useRef(null);
  const panel = useRef(null);
  const user = useSelector((s) => s.auth?.user);
  const { data } = useUnreadCount();
  const count = data?.count ?? 0;
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = bell.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(400, window.innerWidth - 16);
      const top = Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - 180));
      setPosition({ width, top, maxHeight: Math.min(560, window.innerHeight - top - 8),
        left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!bell.current?.contains(e.target) && !panel.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === "Escape") { setOpen(false); bell.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <>
    <button ref={bell} className="mi-notifications__bell" aria-label={`Notifications, ${count} unread`}
      aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <Badge count={count} size="small" offset={[-2, 2]}><BellOutlined style={{ color: "#fff" }} /></Badge>
    </button>
    {open && <Panel user={user} count={count} close={() => { setOpen(false); bell.current?.focus(); }} position={position} panelRef={panel} />}
  </>;
}
