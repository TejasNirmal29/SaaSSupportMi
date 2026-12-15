import { useSelector } from "react-redux";
import { Tabs } from "antd";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import HelpdeskSlaTab from "@features/helpdesk/components/HelpdeskSlaTab";
import HelpdeskRulesTab from "@features/helpdesk/components/HelpdeskRulesTab";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

export default function SlaSettingsPage() {
  const user = useSelector((state) => state.auth?.user);
  const canEdit = user?.role === "ORG_ADMIN" && hasPermission(user, P.SETTINGS_WRITE);
  const canUseSla = hasPlanFeature(user, "sla");

  return (
    <AppLayout>
      <PageShell title="Ticket settings" subtitle="Choose ticket availability, upload rules, and service targets" backPath="/super-admin/settings">
        <Tabs
          defaultActiveKey="rules"
          items={[
            { key: "rules", label: "Ticket rules", children: <HelpdeskRulesTab canEdit={canEdit} /> },
            ...(canUseSla ? [{ key: "sla", label: "SLA & escalation", children: <HelpdeskSlaTab canEdit={canEdit} /> }] : []),
          ]}
        />
      </PageShell>
    </AppLayout>
  );
}
