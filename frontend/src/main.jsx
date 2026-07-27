import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  applyThemeCssVariables,
  getStoredThemeMode,
  resolveThemeMode,
  bootstrapTheme,
} from "@config/theme";
import Fallback from "@components/Fallback";

bootstrapTheme();
applyThemeCssVariables(resolveThemeMode(getStoredThemeMode()));

const App = lazy(() => import("./App"));

const container = document.getElementById("root");
const root = createRoot(container);

root.render(
  <Suspense fallback={<Fallback />}>
    <App />
  </Suspense>,
);
