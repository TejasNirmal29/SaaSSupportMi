import axios from "axios";
import qs from "qs";
import { store } from "@redux/store";
import { logout } from "@redux/features/auth/slice";

const AUTH_LOGIN_PATHS = [
  "auth/org/login",
  "auth/org/select",
  "public/tickets/verify",
  "public/tickets/verification",
  "auth/platform/login",
  "auth/admin/login",
  "auth/technician/login",
  "auth/technician/clock-in",
];

function isAuthLoginRequest(config) {
  const url = String(config?.url || "");
  const full = `${config?.baseURL || ""}${url}`;
  return AUTH_LOGIN_PATHS.some(
    (path) => url.includes(path) || full.includes(path),
  );
}

function getHeaderValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") {
    return headers.get(name) || headers.get(name.toLowerCase()) || null;
  }
  return headers[name] || headers[name.toLowerCase()] || null;
}

function setAuthorization(config, token) {
  const headers = axios.AxiosHeaders.from(config.headers ?? {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }
  config.headers = headers;
}

function bearerFromConfig(config) {
  const raw = getHeaderValue(config?.headers, "Authorization");
  if (typeof raw !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match?.[1] ?? null;
}

function parseError(messages, status) {
  let payload;

  if (!messages) {
    payload = { messages: ["Something went wrong!"] };
  } else if (typeof messages === "string") {
    payload = { messages: [messages] };
  } else if (Array.isArray(messages)) {
    payload = { messages };
  } else if (typeof messages === "object") {
    const fromMessage =
      typeof messages.message === "string" && messages.message.trim()
        ? messages.message.trim()
        : null;
    const fromMessages =
      Array.isArray(messages.messages) && messages.messages.length
        ? messages.messages
        : null;
    const fromError =
      typeof messages.error === "string"
        ? messages.error
        : messages.error?.message || null;
    const normalized =
      fromMessage || fromMessages || fromError || "Request failed";
    payload = {
      messages: Array.isArray(normalized) ? normalized : [normalized],
      ...(Array.isArray(messages.violations) ? { violations: messages.violations } : {}),
      ...(messages.billingOnly === true ? { billingOnly: true } : {}),
      ...(Number.isFinite(Number(messages.retryAfter)) && Number(messages.retryAfter) > 0
        ? { retryAfter: Math.ceil(Number(messages.retryAfter)) }
        : {}),
    };
  } else {
    payload = { messages: ["Something went wrong!"] };
  }

  if (status != null) payload.status = status;
  return Promise.reject(payload);
}

function parseBody(response) {
  if (response.config?.responseType === "blob") {
    return response.data;
  }

  if (response.status >= 200 && response.status < 300) {
    return response.data;
  }
  if (response.status >= 500) {
    return parseError("Internal Server Error", response.status);
  }
  return parseError(response.data ?? "Request failed", response.status);
}

const https = axios.create({
  baseURL: import.meta.env.VITE_BASE_URL,
  paramsSerializer: (params) => qs.stringify(params, { indices: false }),
});

/**
 * Token attach order:
 * 1. Login / public auth → never send Authorization
 * 2. All other requests → Bearer from Redux (sessionStorage via redux-persist)
 * 3. On 401 → logout only if the failed request used the *current* token
 */
https.interceptors.request.use(
  (config) => {
    if (isAuthLoginRequest(config)) {
      setAuthorization(config, null);
      return config;
    }

    const token = store.getState().auth?.token;
    setAuthorization(
      config,
      typeof token === "string" && token.trim() ? token.trim() : null,
    );
    return config;
  },
  (error) => Promise.reject(error),
);

https.interceptors.response.use(
  (response) => parseBody(response),
  (error) => {
    const status = error?.response?.status;
    if (status === 401) {
      if (!isAuthLoginRequest(error?.config)) {
        const failedToken = bearerFromConfig(error?.config);
        const currentToken = store.getState().auth?.token;
        if (currentToken && failedToken && failedToken === currentToken) {
          store.dispatch(logout());
        }
      }
      return parseError(error?.response?.data || "Unauthorized", 401);
    }
    if (error?.response) {
      if (status === 403 && error.response.data?.billingOnly === true) {
        const user = store.getState().auth?.user;
        if (user?.role === "ORG_ADMIN" && user?.isSystemAdmin &&
            window.location.pathname !== "/super-admin/billing") {
          window.location.replace("/super-admin/billing");
        }
      }
      return parseError(error.response.data, status);
    }
    return parseError(error?.message || "Network error", 0);
  },
);

export default https;
