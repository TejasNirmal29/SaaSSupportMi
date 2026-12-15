import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { ConfigProvider } from "antd";
import { store } from "../src/redux/store";
import { completeLogin } from "../src/redux/features/auth/slice";
import MfaSettings from "../src/views/SuperAdmin/Settings/MfaSettings";
const role = new URLSearchParams(location.search).get("role") || "ORG_ADMIN";
store.dispatch(completeLogin({ token: "test-token", user: { id: "test-user", role } }));
createRoot(document.getElementById("root")).render(
  <Provider store={store}><ConfigProvider><MfaSettings /></ConfigProvider></Provider>
);
