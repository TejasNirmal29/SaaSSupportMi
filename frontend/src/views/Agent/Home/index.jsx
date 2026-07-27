import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import { HomePageShell } from "@layouts/HomePageShell";
import { getVisibleNavItems } from "@components/NavigationConfig";

export default function ManagerHome() {
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth.user);

  const visibleItems = useMemo(
    () => getVisibleNavItems("agent", user),
    [user],
  );

  const handleLogout = useCallback(() => {
    navigate("/auth/logout");
  }, [navigate]);

  return (
    <AppLayout home>
      <HomePageShell
        items={visibleItems}
        onLogout={handleLogout}
        role="agent"
      />
    </AppLayout>
  );
}
