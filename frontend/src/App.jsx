import React, { Suspense as AppLoading } from "react";
import { Provider } from "react-redux";
import { store, persistor } from "@redux/store";
import { PersistGate } from "redux-persist/integration/react";
import { BrowserRouter as AppRouter } from "react-router-dom";
import Fallback from "@components/Fallback";
import ErrorBoundary from "@components/ErrorBoundary";
import { ConfigProvider as AppTheme } from "antd";
import NotificationProvider from "@components/NotificationProvider";
import SessionBootstrap from "@components/SessionBootstrap";
import { ThemeProvider, useTheme } from "@contexts/ThemeContext";
import { BranchProvider } from "@contexts/BranchContext";
import { buildAntTheme } from "@config/theme";
import "@styles/themes.css";
import "./global.css";
import FirstLoginPlanModal from "@components/FirstLoginPlanModal";

const Navigation = React.lazy(() => import("@navigation"));

function ThemedApp() {
  const { resolvedMode } = useTheme();
  return (
    <AppTheme theme={buildAntTheme(resolvedMode)}>
      <NotificationProvider>
        <SessionBootstrap>
          <FirstLoginPlanModal />
          <BranchProvider>
            <AppLoading fallback={<Fallback />}>
              <Navigation />
            </AppLoading>
          </BranchProvider>
        </SessionBootstrap>
      </NotificationProvider>
    </AppTheme>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <PersistGate persistor={persistor} loading={<Fallback />}>
          <AppRouter>
            <ThemeProvider>
              <ThemedApp />
            </ThemeProvider>
          </AppRouter>
        </PersistGate>
      </Provider>
    </ErrorBoundary>
  );
}

export default App;
