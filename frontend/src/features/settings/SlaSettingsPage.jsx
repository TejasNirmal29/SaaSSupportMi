import { useSelector } from "react-redux";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import HelpdeskSlaTab from "@features/helpdesk/components/HelpdeskSlaTab";
import { hasPermission, P } from "@helpers/permissions";

export default function SlaSettingsPage() {
  const user = useSelector((state) => state.auth?.user);
  const canEdit = user?.role === "ORG_ADMIN" && hasPermission(user, P.SETTINGS_WRITE);

  return (
    <AppLayout>
      <PageShell title="Ticket settings" subtitle="Resolution targets, escalation rules, and external vendor access" backPath="/super-admin/settings">
        <HelpdeskSlaTab canEdit={canEdit} />
      </PageShell>
    </AppLayout>
  );
}
