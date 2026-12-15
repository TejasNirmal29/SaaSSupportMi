import React from "react";
import "../src/redux/store";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { BrowserRouter } from "react-router-dom";
import { baseApi } from "../src/redux/api/baseApi";
import { applyThemeCssVariables } from "../src/config/theme/css";
import NotificationBell from "../src/views/Notifications";
import NotificationProvider from "../src/components/NotificationProvider";
import "../src/styles/themes.css";

const mode = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";
document.documentElement.dataset.theme = mode;
applyThemeCssVariables(mode);
const role = new URLSearchParams(location.search).get("role") || "ORG_ADMIN";
const auth = { user: { role, isSystemAdmin: role === "ORG_ADMIN", permissions: ["tickets:read"] } };
const store = configureStore({ reducer: { auth: () => auth, [baseApi.reducerPath]: baseApi.reducer },
  middleware: (getDefault) => getDefault().concat(baseApi.middleware) });
createRoot(document.getElementById("root")).render(
  <Provider store={store}><BrowserRouter><NotificationProvider>
    <header style={{ display: "flex", justifyContent: "flex-end", padding: 16 }}><NotificationBell /></header>
  </NotificationProvider></BrowserRouter></Provider>
);
