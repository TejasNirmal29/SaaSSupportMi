import { useMemo } from "react";
import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import { HomePageShell } from "@layouts/HomePageShell";
import { getVisibleNavItems } from "@components/NavigationConfig";

export default function SuperAdminHome() {
  const user = useSelector((state) => state.auth.user);
  const visibleItems = useMemo(
    () => getVisibleNavItems("superadmin", user),
    [user],
  );
  return (
    <AppLayout home>
      <HomePageShell items={visibleItems} role="superadmin" />
    </AppLayout>
  );
}
