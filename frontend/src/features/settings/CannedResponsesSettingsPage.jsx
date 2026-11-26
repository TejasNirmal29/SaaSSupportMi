import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import HelpdeskCannedTab from "@features/helpdesk/components/HelpdeskCannedTab";
import { hasPermission, P } from "@helpers/permissions";

export default function CannedResponsesSettingsPage() {
  const user = useSelector((state) => state.auth?.user);
  const canManage = user?.role === "ORG_ADMIN" && hasPermission(user, P.SETTINGS_WRITE);

  return (
    <AppLayout>
      <PageShell title="Canned responses" subtitle="Manage reusable ticket reply templates" backPath="/super-admin/settings">
        <HelpdeskCannedTab canManage={canManage} />
      </PageShell>
    </AppLayout>
  );
}
