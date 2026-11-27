import { Collapse, Flex, Typography, Tag, Button, Divider } from "antd";
import { useNavigate } from "react-router-dom";
import {
  LoginOutlined,
  HomeOutlined,
  FileTextOutlined,
  MailOutlined,
  TeamOutlined,
  UserOutlined,
  SettingOutlined,
  CustomerServiceOutlined,
  CheckCircleOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";

const { Title, Text, Paragraph } = Typography;

const BRAND = "#701a40";

function Term({ children }) {
  return (
    <Text strong style={{ color: "#0f172a" }}>
      {children}
    </Text>
  );
}

function Steps({ items }) {
  return (
    <ol
      style={{
        margin: "8px 0 0",
        paddingLeft: 22,
        color: "#334155",
        lineHeight: 1.65,
      }}
    >
      {items.map((item, i) => (
        <li key={i} style={{ marginBottom: 6 }}>
          {item}
        </li>
      ))}
    </ol>
  );
}

function Tip({ children }) {
  return (
    <Paragraph
      style={{
        margin: "12px 0 0",
        padding: "10px 12px",
        background: "#f8fafc",
        border: "1px solid #e2e8f0",
        borderRadius: 8,
        color: "#475569",
        fontSize: 13,
      }}
    >
      <CheckCircleOutlined style={{ color: "#059669", marginRight: 6 }} />
      {children}
    </Paragraph>
  );
}

function LinkBtn({ to, label, onNavigate }) {
  return (
    <Button
      type="link"
      style={{ paddingInline: 0, color: BRAND, height: "auto" }}
      onClick={() => onNavigate(to)}
    >
      {label} →
    </Button>
  );
}

function HowTo({ icon, color, title, intro, steps, tip, links, onNavigate }) {
  return (
    <Flex vertical gap={4}>
      <Flex align="center" gap={10} style={{ marginBottom: 4 }}>
        <Flex
          align="center"
          justify="center"
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: `${color}14`,
            color,
            fontSize: 16,
            flexShrink: 0,
          }}
        >
          {icon}
        </Flex>
        <Title level={5} style={{ margin: 0, color: "#0f172a" }}>
          {title}
        </Title>
      </Flex>
      {intro && (
        <Paragraph style={{ marginBottom: 0, color: "#334155" }}>{intro}</Paragraph>
      )}
      {steps?.length > 0 && <Steps items={steps} />}
      {tip && <Tip>{tip}</Tip>}
      {links?.length > 0 && (
        <Flex gap={16} wrap="wrap" style={{ marginTop: 10 }}>
          {links.map((l) => (
            <LinkBtn key={l.to} to={l.to} label={l.label} onNavigate={onNavigate} />
          ))}
        </Flex>
      )}
    </Flex>
  );
}

function buildGuides(navigate) {
  return [
    {
      key: "sign-in",
      label: "How to sign in (and which portal)",
      children: (
        <HowTo
          icon={<LoginOutlined />}
          color="#701a40"
          title="Sign in the right way"
          intro={
            <>
              Everyone in your company uses <Term>Organization Login</Term>. Your role
              then opens the correct home — Org Admin or Employee. Platform operators
              use a separate Super Admin login.
            </>
          }
          steps={[
            <>
              Open the sign-in hub at <Term>/auth/login</Term>, or go straight to your
              org URL: <Term>/auth/org/your-slug</Term>.
            </>,
            <>
              Enter your <Term>organization slug</Term>, <Term>work email</Term>, and{" "}
              <Term>password</Term>.
            </>,
            <>
              After login you land on <Term>Org Admin Home</Term> (
              <Term>/super-admin/home</Term>) or <Term>Employee Home</Term> (
              <Term>/agent/home</Term>), depending on your role.
            </>,
            <>
              Forgot password? Use <Term>Forgot password</Term> with your{" "}
              <Term>organization code</Term> and <Term>email</Term>. You will get a
              reset link by email (this always uses SMTP — it is not plan-gated).
            </>,
            <>
              Need status without signing in? Use <Term>Track a ticket</Term> at{" "}
              <Term>/track</Term> with org slug + ticket number (links in emails also
              open here).
            </>,
          ]}
          tip="There is no separate technician login. Employees and admins share Organization Login."
          links={[
            { to: Constants.Paths.ADMIN_HOME, label: "Open Org Admin Home" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "homes",
      label: "How to use Home (Org Admin & Employee)",
      children: (
        <Flex vertical gap={12}>
          <HowTo
            icon={<HomeOutlined />}
            color="#1e1b4b"
            title="Org Admin Home"
            intro="Tiles on home are filtered by your permissions and plan. Typical tiles:"
            steps={[
              <>
                <Term>New Ticket</Term> — raise a support request.
              </>,
              <>
                <Term>Tickets</Term> — search, filter, assign, and close work.
              </>,
              <>
                <Term>Customers</Term> — requesters / company contacts tickets are for.
              </>,
              <>
                <Term>Users</Term> — people who sign in (admins and employees).
              </>,
              <>
              <Term>SLA Alerts</Term> and <Term>Reports → SLA Performance</Term> —
                available when your plan includes SLA.
              </>,
              <>
                <Term>Reports</Term> — only if your plan includes reports.
              </>,
              <>
                <Term>Settings</Term> — roles, catalog, departments, audit, profile, and
                these guides.
              </>,
            ]}
            links={[{ to: Constants.Paths.ADMIN_HOME, label: "Go to Org Admin Home" }]}
            onNavigate={navigate}
          />
          <Divider style={{ margin: "4px 0" }} />
          <HowTo
            icon={<HomeOutlined />}
            color="#701a40"
            title="Employee Home"
            intro="Employee home stays focused on working tickets:"
            steps={[
              <>
                <Term>New Ticket</Term> — raise a request (you become the assignee).
              </>,
              <>
                <Term>My Queue</Term> — tickets you are allowed to see.
              </>,
              <>
                <Term>SLA Alerts</Term> — at-risk or breached work (plan feature).
              </>,
            ]}
            tip="Employees do not get Customers, Users, Reports, or Settings on home. Ask an Org Admin for setup changes."
            onNavigate={navigate}
          />
        </Flex>
      ),
    },
    {
      key: "raise-ticket-admin",
      label: "How to raise a ticket (Org Admin)",
      children: (
        <HowTo
          icon={<FileTextOutlined />}
          color="#2563eb"
          title="Create a ticket as Org Admin"
          intro={
            <>
              Path: Home → <Term>New Ticket</Term> (
              <Term>/super-admin/tickets/new</Term>).
            </>
          }
          steps={[
            <>
              Choose <Term>Ticket Type</Term>: <Term>External (customer)</Term> or{" "}
              <Term>Internal</Term>.
            </>,
            <>
              Fill required <Term>Subject</Term> (3–200 characters) and{" "}
              <Term>Description</Term> (10–5000 characters).
            </>,
            <>
              For <Term>External</Term> tickets, <Term>Search Customer</Term> (required)
              or create a <Term>New Customer</Term>. You can add service location and an
              alternate on-site contact number.
            </>,
            <>
              Optionally set <Term>Category</Term>, <Term>Department</Term>,{" "}
              <Term>Priority</Term> (default Medium), <Term>Source</Term>, and{" "}
              <Term>Assign User(s)</Term>.
            </>,
            <>
              Submit. You open the ticket detail page. Status usually moves{" "}
              <Term>Open → In Progress → Pending → Closed</Term>.
            </>,
          ]}
          tip="External tickets with a customer can trigger create emails (see Email guide). Internal tickets without a customer do not email a customer POC."
          links={[
            { to: Constants.Paths.ADMIN_TICKET_NEW, label: "Create Ticket" },
            { to: Constants.Paths.ADMIN_TICKETS, label: "All Tickets" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "raise-ticket-employee",
      label: "How to raise a ticket (Employee)",
      children: (
        <HowTo
          icon={<FileTextOutlined />}
          color="#701a40"
          title="Raise a ticket as Employee"
          intro={
            <>
              Path: Home → <Term>New Ticket</Term> (
              <Term>/agent/tickets/new</Term>), titled <Term>Raise Ticket</Term>.
            </>
          }
          steps={[
            <>
              Choose <Term>External (customer)</Term> or <Term>Internal</Term>.
            </>,
            <>
              Enter <Term>Subject</Term> and <Term>Description</Term> (same length rules
              as admin).
            </>,
            <>
              For external work, <Term>Select Customer</Term> (required). Quick-create
              customer is admin-only on this form.
            </>,
            <>
              Optionally set category, department, priority, and source. There is{" "}
              <Term>no assignee picker</Term> — you are assigned automatically.
            </>,
            <>
              Submit, then work the ticket from <Term>My Queue</Term>.
            </>,
          ]}
          links={[
            { to: Constants.Paths.AGENT_TICKET_NEW, label: "Raise Ticket" },
            { to: Constants.Paths.AGENT_TICKETS, label: "My Queue" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "work-tickets",
      label: "How to work, assign, comment & close",
      children: (
        <HowTo
          icon={<FileTextOutlined />}
          color="#0f766e"
          title="Day-to-day ticket work"
          steps={[
            <>
              Open <Term>Tickets</Term> (admin) or <Term>My Queue</Term> (employee). Use
              presets such as All, My open, Unassigned, or SLA breached (when SLA is on
              your plan).
            </>,
            <>
              Open a ticket to update status and priority. Priority levels:{" "}
              <Term>Low / Medium / High / Urgent</Term>.
            </>,
            <>
              <Term>Assign</Term> or reassign from ticket detail (admin; needs assign
              permission and plan feature <Term>Assign Users</Term>).
            </>,
            <>
              Add <Term>comments</Term> for collaboration. Internal notes stay
              staff-only. The first non-internal staff comment records first response
              time.
            </>,
            <>
              <Term>Close Ticket</Term> with outcome / work notes (resolution). You can
              attach proof photos when needed.
            </>,
          ]}
          tip="Comments do not send email and do not create in-app notifications. Use assign and status changes when people need to be notified."
          links={[{ to: Constants.Paths.ADMIN_TICKETS, label: "Open Tickets" }]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "email",
      label: "How email & notifications work",
      children: (
        <HowTo
          icon={<MailOutlined />}
          color="#d97706"
          title="What mail is sent (and when)"
          intro={
            <>
              Ticket emails need plan feature <Term>Email Notifications</Term> and
              working SMTP on the server (
              <Term>SMTP_HOST</Term>, <Term>SMTP_PORT</Term>, <Term>SMTP_USER</Term>,{" "}
              <Term>SMTP_PASS</Term>, <Term>SMTP_SECURE</Term>). Password-reset mail
              always tries SMTP.
            </>
          }
          steps={[
            <>
              <Term>Ticket created</Term> (with a customer) → email to the customer’s{" "}
              <Term>POC email</Term>. Org admins also get an in-app notification.
            </>,
            <>
              <Term>Assignees on create</Term> → email to assignees only when a customer
              is present and email feature is on. Assignees also get in-app{" "}
              <Term>assigned</Term> notifications.
            </>,
            <>
              <Term>Assign / reassign</Term> → email to customer POC and assignees; in-app
              for assignees.
            </>,
            <>
              <Term>Ticket closed</Term> (external) → email to customer POC; in-app
              closed notification.
            </>,
            <>
              <Term>SLA user reminder</Term> / <Term>admin escalation</Term> (cron) →
              email to assignees or escalation admins; optional{" "}
              <Term>HELPDESK_EMAIL</Term> for escalations. In-app alerts are created too.
            </>,
            <>
              <Term>Password reset</Term> → email with reset link (not plan-gated).
            </>,
            <>
              <Term>User credentials</Term> → emailed on the credentials / bulk send
              path (not automatically on every single user create).
            </>,
          ]}
          tip="No email on comments. Internal tickets without a customer skip customer create/close mail. Public app URL for links comes from FRONTEND_BASE_URL / APP_PUBLIC_URL."
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "customers-users",
      label: "How to set up Customers & Users",
      children: (
        <Flex vertical gap={12}>
          <HowTo
            icon={<TeamOutlined />}
            color="#059669"
            title="Customers (requesters)"
            intro="Customers are who the ticket is for — company + contact person — not a sales CRM."
            steps={[
              <>
                Open <Term>Customers</Term> → onboard / create.
              </>,
              <>
                Required: <Term>Company Name</Term>, <Term>City</Term>,{" "}
                <Term>Contact Person Name</Term>, <Term>Mobile Number</Term>,{" "}
                <Term>Email Address</Term>.
              </>,
              <>
                Optional: office address, maps link, allow portal access.
              </>,
              <>
                Respect plan limit <Term>max customers</Term> (
                <Term>maxContacts</Term>).
              </>,
            ]}
            links={[
              { to: Constants.Paths.ADMIN_CONTACTS, label: "Go to Customers" },
            ]}
            onNavigate={navigate}
          />
          <Divider style={{ margin: "4px 0" }} />
          <HowTo
            icon={<UserOutlined />}
            color="#d97706"
            title="Users (who sign in)"
            intro="Users are Org Admins and Employees. Each gets a portal role plus an org role for permissions."
            steps={[
              <>
                Open <Term>Users</Term> → <Term>Add user</Term>.
              </>,
              <>
                Required: <Term>Full Name</Term>, <Term>City</Term>,{" "}
                <Term>Phone Number</Term>, <Term>Email Address</Term>,{" "}
                <Term>Role & permissions</Term>. Add a <Term>Portal Password</Term> (min
                8) when they should sign in.
              </>,
              <>
                Watch plan caps for agents and org admins.
              </>,
            ]}
            tip="Use clear org roles so each person only sees the tickets they should (Own, Assigned, Department, or Organization)."
            links={[{ to: Constants.Paths.ADMIN_AGENTS, label: "Go to Users" }]}
            onNavigate={navigate}
          />
        </Flex>
      ),
    },
    {
      key: "setup",
      label: "How to set up the workspace (first time)",
      children: (
        <HowTo
          icon={<SettingOutlined />}
          color="#64748b"
          title="Recommended setup order"
          intro="Do this once before inviting everyone to raise tickets."
          steps={[
            <>
              <Term>Roles & Permissions</Term> — choose base portal (Org Admin /
              Employee), permissions, and ticket visibility.
            </>,
            <>
              Create <Term>Departments</Term> — if you route work by team (used with
              department ticket visibility).
            </>,
            <>
              Create <Term>Branches</Term> for each office — on each user set{" "}
              <Term>Branch Access</Term> (assigned + primary). Roles with{" "}
              <Term>My branch tickets</Term> see work in any assigned office.
            </>,
            <>
              <Term>Ticket Categories</Term> (Settings) — manage the categories used
              by ticket forms and canned responses.
            </>,
            <>
              Add <Term>Users</Term> (department + Branch Access), then{" "}
              <Term>Customers</Term> as needed.
            </>,
            <>
              If your plan includes SLA: configure <Term>Settings → SLA settings</Term>.
            </>,
            <>
              Raise one test ticket with a branch selected, assign it, comment, and close
              it end-to-end.
            </>,
          ]}
          links={[
            { to: "/super-admin/roles", label: "Roles" },
            { to: "/super-admin/departments", label: "Departments" },
            { to: "/super-admin/branches", label: "Branches" },
            { to: "/super-admin/ticket-categories", label: "Ticket Categories" },
            { to: Constants.Paths.ADMIN_SETTINGS, label: "Settings hub" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "sla",
      label: "How to configure SLA",
      children: (
        <HowTo
          icon={<CustomerServiceOutlined />}
          color="#701a40"
          title="SLA performance and settings"
          intro={
            <>
              Available when plan feature <Term>SLA</Term> is on. Performance is under{" "}
              <Term>Reports</Term>; SLA targets and canned responses are under{" "}
              <Term>Settings</Term>.
            </>
          }
          steps={[
            <>
              Open <Term>Reports → SLA Performance</Term> to review compliance, breach,
              first response, and resolution metrics.
            </>,
            <>
              In <Term>SLA settings</Term>, set <Term>resolution hours by priority</Term>{" "}
              (Low / Medium / High / Urgent), plus user reminder and admin escalation
              hours.
            </>,
            <>
              Watch <Term>SLA Alerts</Term> on admin or employee home for at-risk and
              breached tickets. Assign or escalate before breach when you can.
            </>,
            <>
              Manage reusable reply templates in <Term>Settings → Canned responses</Term>.
              Saved ticket views remain available from the ticket list.
            </>,
          ]}
          tip="SLA clocks apply on create and when priority changes. Reminder and escalation emails follow the Email guide and need email notifications on the plan."
          links={[
            { to: "/super-admin/performance", label: "Reports" },
            { to: "/super-admin/settings/sla", label: "SLA settings" },
            { to: "/super-admin/settings/canned-responses", label: "Canned responses" },
            { to: "/super-admin/reminders", label: "SLA Alerts" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
    {
      key: "settings-plan",
      label: "Settings, plan & audit",
      children: (
        <HowTo
          icon={<SettingOutlined />}
          color="#4338ca"
          title="Settings hub extras"
          steps={[
            <>
              <Term>Profile</Term> — your name and contact details.
            </>,
            <>
              <Term>Change password</Term> — update sign-in password.
            </>,
            <>
              <Term>Plan & usage</Term> — see limits (users, tickets/month, customers,
              storage) and which features are on. Org admins cannot self-upgrade; the
              platform operator assigns the plan.
            </>,
            <>
              <Term>Audit Log</Term> — who changed what (plan feature). Read-only
              history for security.
            </>,
            <>
              <Term>Reports</Term> — volume and performance views when the reports
              feature is enabled.
            </>,
          ]}
          links={[
            { to: Constants.Paths.ADMIN_SETTINGS, label: "Back to Settings" },
            { to: "/super-admin/audit-trail", label: "Audit Log" },
            { to: "/super-admin/performance", label: "Reports" },
          ]}
          onNavigate={navigate}
        />
      ),
    },
  ];
}

export default function HelpGuidesPage() {
  const navigate = useNavigate();
  const guides = buildGuides(navigate);

  const items = guides.map((g) => ({
    key: g.key,
    label: (
      <Text strong style={{ fontSize: 15, color: "#0f172a" }}>
        {g.label}
      </Text>
    ),
    children: g.children,
  }));

  return (
    <AppLayout>
      <PageShell
        title="Help & guides"
        subtitle="Practical how-tos for home, tickets, email, and setup"
        backPath={Constants.Paths.ADMIN_SETTINGS}
      >
        <Flex vertical gap={10} style={{ marginBottom: 20, maxWidth: 760 }}>
          <Paragraph style={{ marginBottom: 0, color: "#475569" }}>
            Step-by-step guides for the real screens in this product — how to sign in,
            use each home, raise and close tickets, and when email is sent. Open a
            topic, follow the steps, then use the links to jump into the app.
          </Paragraph>
          <Flex gap={8} wrap="wrap">
            <Tag color="blue">How to</Tag>
            <Tag color="green">Accurate to current app</Tag>
            <Tag color="gold">Plan features called out</Tag>
          </Flex>
        </Flex>

        <Collapse
          accordion
          defaultActiveKey={["sign-in"]}
          items={items}
          style={{
            background: "#fff",
            borderRadius: 12,
            border: "1px solid #e8ecf1",
            overflow: "hidden",
          }}
        />
      </PageShell>
    </AppLayout>
  );
}
