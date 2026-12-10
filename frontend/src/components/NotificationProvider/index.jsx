import { createContext, useContext, useEffect } from "react";
import { notification as antdNotification } from "antd";

const NotificationContext = createContext();
const NOTIFICATION_EVENT = "supportmi:notification";
const TYPES = ["success", "error", "warning", "info"];
const TITLES = {
  success: "Success",
  error: "Action failed",
  warning: "Action needed",
  info: "Update",
};
const DEFAULT_SUBTITLES = {
  success: "Your action completed successfully.",
  error: "Please try again. If the problem continues, contact support.",
  warning: "Review the information and try again.",
  info: "There is an update for you.",
};

function formatNotification(type, options = {}) {
  const hasDescription = options.subtitle || options.description;
  const title =
    options.title ??
    (hasDescription ? options.message : undefined) ??
    TITLES[type];
  const subtitle =
    options.subtitle ??
    options.description ??
    (!hasDescription ? options.message : undefined) ??
    DEFAULT_SUBTITLES[type];

  return { ...options, message: title, description: subtitle };
}

function emitNotification(type, content) {
  if (typeof window === "undefined" || !TYPES.includes(type)) return;
  const options =
    typeof content === "string" ? { message: content } : content ?? {};
  window.dispatchEvent(
    new CustomEvent(NOTIFICATION_EVENT, { detail: { type, options } }),
  );
}

// Compatibility APIs route legacy message/notification calls through this provider.
export const message = Object.fromEntries(
  TYPES.map((type) => [type, (content) => emitNotification(type, content)]),
);
export const notification = Object.fromEntries(
  TYPES.map((type) => [type, (options) => emitNotification(type, options)]),
);

const NotificationProvider = ({ children }) => {
  const [api, contextHolder] = antdNotification.useNotification({
    placement: "topRight",
  });

  useEffect(() => {
    const handleNotification = (event) => {
      const { type, options } = event.detail ?? {};
      if (TYPES.includes(type)) api[type](formatNotification(type, options));
    };
    window.addEventListener(NOTIFICATION_EVENT, handleNotification);
    return () => window.removeEventListener(NOTIFICATION_EVENT, handleNotification);
  }, [api]);

  const notify = (type, options = {}) => {
    if (TYPES.includes(type)) api[type](formatNotification(type, options));
  };

  return (
    <NotificationContext.Provider value={{ notify }}>
      {contextHolder}
      {children}
    </NotificationContext.Provider>
  );
};

export default NotificationProvider;
export const useNotifier = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifier must be used within a NotificationProvider");
  }
  return context.notify;
};
