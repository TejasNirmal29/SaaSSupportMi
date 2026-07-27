import axios from "axios";
import qs from "qs";
import { store } from "@redux/store";
import { logout } from "@redux/features/auth/slice";

const AUTH_LOGIN_PATHS = [
  "/auth/org/login",
  "/auth/platform/login",
  "/auth/admin/login",
  "/auth/technician/login",
  "/auth/technician/clock-in",
];

function isAuthLoginRequest(config) {
  const url = String(config?.url || "");
  return AUTH_LOGIN_PATHS.some((path) => url.includes(path));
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
    const normalized =
      messages.messages ||
      messages.message ||
      messages.error ||
      "Request failed";
    payload = {
      messages: Array.isArray(normalized) ? normalized : [normalized],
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
  return parseError(
    response.data.messages ?? response.data.message ?? "Request failed",
    response.status,
  );
}

const https = axios.create({
  baseURL: import.meta.env.VITE_BASE_URL,
  paramsSerializer: (params) => qs.stringify(params, { indices: false }),
});

https.interceptors.request.use(
  (config) => {
    const token = store.getState().auth?.token;
    config.headers = {
      ...config.headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    return config;
  },
  (error) => Promise.reject(error),
);

https.interceptors.response.use(
  (response) => parseBody(response),
  (error) => {
    const status = error?.response?.status;
    if (status === 401) {
      // Login failures must not clear an existing session or mask the API message.
      if (!isAuthLoginRequest(error?.config)) {
        store.dispatch(logout());
      }
      return parseError(error?.response?.data || "Unauthorized", 401);
    }
    if (error?.response) {
      return parseError(error.response.data, status);
    }
    return parseError(error?.message || "Network error", 0);
  },
);

export default https;
