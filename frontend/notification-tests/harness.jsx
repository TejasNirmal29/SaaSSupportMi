import React from "react";
import { store as appStore } from "../src/redux/store";
import { completeLogin } from "../src/redux/features/auth/slice";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { BrowserRouter } from "react-router-dom";
import { ConfigProvider } from "antd";
import { buildAntTheme } from "../src/config/theme/antd";
import { baseApi } from "../src/redux/api/baseApi";
import { applyThemeCssVariables } from "../src/config/theme/css";
import NotificationBell from "../src/views/Notifications";
import NotificationProvider from "../src/components/NotificationProvider";
import "../src/styles/themes.css";
import "../src/global.css";

const mode = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";
document.documentElement.dataset.theme = mode;
applyThemeCssVariables(mode);
const role = new URLSearchParams(location.search).get("role") || "ORG_ADMIN";
const auth = { user: { role, isSystemAdmin: role === "ORG_ADMIN", permissions: ["tickets:read"] } };
const mockStore = configureStore({ reducer: { auth: () => auth, [baseApi.reducerPath]: baseApi.reducer },
  middleware: (getDefault) => getDefault().concat(baseApi.middleware) });
const live = new URLSearchParams(location.search).get("live") === "1";
if (live) appStore.dispatch(completeLogin(JSON.parse(sessionStorage.getItem("notification-test-account"))));
const store = live ? appStore : mockStore;
createRoot(document.getElementById("root")).render(
  <Provider store={store}><BrowserRouter><ConfigProvider theme={buildAntTheme(mode)}><NotificationProvider>
    <header className="app-header app-header--home" style={{ display: "flex", justifyContent: "space-between", padding: 16, background: "#701a40", color: "white" }}>
      <strong>Support MI</strong><NotificationBell />
    </header>
  </NotificationProvider></ConfigProvider></BrowserRouter></Provider>
);
