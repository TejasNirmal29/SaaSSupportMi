import { useMemo } from "react";
import { Flex, Typography, Grid, Card } from "antd";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  SafetyCertificateOutlined,
  AppstoreOutlined,
  ApartmentOutlined,
  BankOutlined,
  AuditOutlined,
  UserOutlined,
  LockOutlined,
  CloudOutlined,
  CreditCardOutlined,
  QuestionCircleOutlined,
  BellOutlined,
  MessageOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import PlanUsageCard from "@components/PlanUsageCard";
import Constants from "@constants";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

const BRAND = "#701a40";

const ORG_LINKS = [
  {
    key: "billing",
    label: "Billing & subscription",
    description: "Choose a plan and manage recurring payments",
    icon: <CreditCardOutlined />,
    path: "/super-admin/billing",
    color: "#701a40",
  },
  {
    key: "roles",
    label: "Roles & Permissions",
    description: "Who can do what in your workspace",
    icon: <SafetyCertificateOutlined />,
    path: "/super-admin/roles",
    color: "#4338ca",
    permissionKey: P.ROLES_MANAGE,
  },
  {
    key: "ticket-categories",
    label: "Ticket Categories",
    description: "Manage the categories used on tickets and canned responses",
    icon: <AppstoreOutlined />,
    path: "/super-admin/ticket-categories",
    color: "#312e81",
    permissionKey: P.CATALOG_READ,
  },
  {
    key: "sla-settings",
    label: "SLA settings",
    description: "Configure resolution targets and escalation reminders",
    icon: <BellOutlined />,
    path: "/super-admin/settings/sla",
    color: "#ef4444",
    permissionKey: P.SETTINGS_READ,
    featureKey: "sla",
  },
  {
    key: "canned-responses",
    label: "Canned responses",
    description: "Manage reusable ticket reply templates",
    icon: <MessageOutlined />,
    path: "/super-admin/settings/canned-responses",
    color: "#0891b2",
    permissionKey: P.SETTINGS_READ,
  },
  {
    key: "departments",
    label: "Departments",
    description: "Org structure for tickets",
    icon: <ApartmentOutlined />,
    path: "/super-admin/departments",
    color: "#4f46e5",
    permissionKey: P.DEPARTMENTS_READ,
  },
  {
    key: "branches",
    label: "Branches",
    description: "Offices, members, and branch ticket scope",
    icon: <BankOutlined />,
    path: Constants.Paths.ADMIN_BRANCHES,
    color: "#0f766e",
    permissionKey: P.BRANCHES_READ,
  },
  {
    key: "audit-trail",
    label: "Audit Log",
    description: "Who changed what, and when",
    icon: <AuditOutlined />,
    path: "/super-admin/audit-trail",
    color: "#7c3aed",
    permissionKey: P.AUDIT_READ,
    featureKey: "auditLogs",
  },
];

const ACCOUNT_LINKS = [
  {
    key: "profile",
    label: "Profile",
    description: "Your name, contact, and details",
    icon: <UserOutlined />,
    path: "/super-admin/profile",
    color: "#701a40",
  },
  {
    key: "password",
    label: "Change password",
    description: "Update your sign-in password",
    icon: <LockOutlined />,
    path: "/auth/change-password",
    color: "#b45309",
  },
];

const HELP_LINKS = [
  {
    key: "help-guides",
    label: "Help & guides",
    description: "How to raise tickets, email, home, and setup — step by step",
    icon: <QuestionCircleOutlined />,
    path: Constants.Paths.ADMIN_HELP_GUIDES,
    color: "#0f766e",
  },
];

function SettingsTile({ item, onClick }) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const iconSize = isMobile ? 40 : 48;

  return (
    <Card
      hoverable
      onClick={onClick}
      style={{
        borderRadius: 12,
        border: "1px solid #e8ecf1",
        height: "100%",
        cursor: "pointer",
      }}
      styles={{ body: { padding: isMobile ? 16 : 20 } }}
    >
      <Flex gap={14} align="flex-start">
        <Flex
          align="center"
          justify="center"
          style={{
            width: iconSize,
            height: iconSize,
            borderRadius: 12,
            background: `${item.color}14`,
            color: item.color,
            fontSize: isMobile ? 20 : 22,
            flexShrink: 0,
          }}
        >
          {item.icon}
        </Flex>
        <Flex vertical gap={2}>
          <Text strong style={{ fontSize: 15, color: "#0f172a" }}>
            {item.label}
          </Text>
          <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.4 }}>
            {item.description}
          </Text>
        </Flex>
      </Flex>
    </Card>
  );
}

function Section({ title, children }) {
  return (
    <Flex vertical gap={12} style={{ marginBottom: 28 }}>
      <Title level={5} style={{ margin: 0, color: BRAND }}>
        {title}
      </Title>
      {children}
    </Flex>
  );
}

export default function OrgAdminSettings() {
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth.user);
  const screens = useBreakpoint();

  const orgLinks = useMemo(
    () =>
      ORG_LINKS.filter((item) => {
        if (item.permissionKey && !hasPermission(user, item.permissionKey)) {
          return false;
        }
        if (item.featureKey && !hasPlanFeature(user, item.featureKey)) {
          return false;
        }
        return true;
      }),
    [user],
  );

  const cols = screens.md ? 2 : 1;

  return (
    <AppLayout>
      <PageShell
        title="Settings"
        subtitle="Organization configuration and your account"
        backPath={Constants.Paths.ADMIN_HOME}
      >
        <Section title="Organization">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
              marginBottom: 16,
            }}
          >
            {orgLinks.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
          <Flex vertical gap={8}>
            <Flex align="center" gap={8}>
              <CloudOutlined style={{ color: "#2563eb" }} />
              <Text strong style={{ fontSize: 13 }}>
                Plan &amp; usage
              </Text>
            </Flex>
            <PlanUsageCard />
          </Flex>
        </Section>

        <Section title="Account">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
            }}
          >
            {ACCOUNT_LINKS.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        </Section>

        <Section title="Help">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gap: 12,
            }}
          >
            {HELP_LINKS.map((item) => (
              <SettingsTile
                key={item.key}
                item={item}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        </Section>
      </PageShell>
    </AppLayout>
  );
}



// import {
//   User,
//   Lock,
//   CalendarDays,
//   Building2,
//   CreditCard,
//   ReceiptText,
//   ChevronRight,
//   MessageSquareText,
//   ShieldCheck,
//   Laptop,
//   GitBranch,
//   CircleHelp,
//   Video,
//   Headset,
//   ShieldAlert,
//   UserCog,
//   KeyRound,
// } from "lucide-react";
// import { useEffect, useMemo, useState, lazy, Suspense } from "react";
// import AdminSubHeader from "@/components/AdminSubHeader";

// // EXACT ORIGINAL IMPORTS
// const Profile = lazy(() => import("./Profile"));
// const RecoveryAccountSettings = lazy(() => import("./RecoveryAccountSettings"));
// const ChangePassword = lazy(() => import("./ChangePassword"));
// const GoogleCalendarSettings = lazy(() => import("./GoogleCalendarSettings"));
// const OrganizationSettings = lazy(() => import("./OrganizationSettings"));
// const DepartmentsSettings = lazy(() => import("./DepartmentsSettings"));
// const AdminsSettings = lazy(() => import("./AdminsSettings"));
// const CheckInRulesPage = lazy(() => import("./CheckInRulesPage"));
// const BranchManagement = lazy(() => import("./BranchManagement"));
// const AuthenticatorSettings = lazy(() => import("./AuthenticatorSettings"));
// const DeviceSessionsSettings = lazy(() => import("./DeviceSessionsSettings"));
// const FeedbackReviewsPage = lazy(() => import("./FeedbackReviewsPage"));
// const YouTubeVideosPage = lazy(() => import("./YouTubeVideosPage"));
// const FaqPage = lazy(() => import("./FaqPage"));
// const TalkToExpertPage = lazy(() => import("./TalkToExpertPage"));
// const SubscriptionPage = lazy(() => import("@/pages/org/SubscriptionPage"));

// import { useSelector } from "react-redux";
// import { useSearchParams } from "react-router-dom";
// import { selectUser } from "@/lib/features/auth/authSlice";

// const BRAND = "#701a40";

// // TILE COMPONENT (Styled to match the screenshot)
// function SettingsTile({ item, onClick }) {
//   const Icon = item.icon;
//   return (
//     <button
//       type="button"
//       onClick={onClick}
//       className="group flex w-full items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/40 sm:p-5"
//     >
//       <span
//         className="flex size-12 shrink-0 items-center justify-center rounded-xl"
//         style={{ backgroundColor: `${item.color}14`, color: item.color }}
//       >
//         <Icon className="size-6" aria-hidden="true" />
//       </span>
//       <span className="flex min-w-0 flex-1 flex-col gap-1">
//         <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-slate-900">
//           {item.label}
//           {item.badge && (
//             <span className="rounded-full border border-amber-200 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
//               {item.badge}
//             </span>
//           )}
//         </span>
//         <span className="text-sm leading-snug text-slate-500">{item.description}</span>
//       </span>
//     </button>
//   );
// }

// // SECTION COMPONENT
// function Section({ title, children }) {
//   return (
//     <div className="mb-8">
//       <h2 className="mb-4 text-[15px] font-bold" style={{ color: BRAND }}>
//         {title}
//       </h2>
//       <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
//     </div>
//   );
// }

// export default function Settings() {
//   const user = useSelector(selectUser);
//   const [searchParams, setSearchParams] = useSearchParams();

//   const role = user?.role;
//   const isOrgAdmin = role === "admin";
//   const isSuperAdmin = role === "super_admin";
//   const isBranchManager = role === "user" && user?.branch_access_role === "branch_admin";
//   const isBillingOnly = isOrgAdmin && user?.billing_only === true;

//   const settingsGroups = useMemo(() => {
//     const groups = [];

//     if (!isSuperAdmin) {
//       const organizationItems = isOrgAdmin
//         ? isBillingOnly
//           ? [
//               {
//                 key: "billing",
//                 label: "Billing",
//                 description: "Choose a plan and manage recurring payments",
//                 icon: CreditCard,
//                 color: "#701a40",
//               },
//             ]
//           : [
//               {
//                 key: "organization",
//                 label: "Organization",
//                 description: "Company profile, branding, and contact details",
//                 icon: Building2,
//                 color: "#701a40",
//               },
//               {
//                 key: "departments",
//                 label: "Departments",
//                 description: "Teams and departments in your organization",
//                 icon: Building2,
//                 color: "#4f46e5",
//               },
//               {
//                 key: "admins",
//                 label: "Admins",
//                 description: "People who can manage your organization",
//                 icon: UserCog,
//                 color: "#4338ca",
//               },
//               {
//                 key: "checkin",
//                 label: "Check-in rules",
//                 description: "Attendance rules, policies, and exceptions",
//                 icon: ShieldAlert,
//                 color: "#ef4444",
//               },
//               {
//                 key: "branches",
//                 label: "Branches & gates",
//                 description: "Offices, gates, and branch access scope",
//                 icon: GitBranch,
//                 color: "#0f766e",
//               },
//               {
//                 key: "billing",
//                 label: "Billing",
//                 description: "Choose a plan and manage recurring payments",
//                 icon: CreditCard,
//                 color: "#701a40",
//               },
//               {
//                 key: "usage",
//                 label: "Usage",
//                 description: "Your plan usage and consumption overview",
//                 icon: ReceiptText,
//                 color: "#0891b2",
//               },
//             ]
//         : [
//             ...(isBranchManager
//               ? [
//                   {
//                     key: "departments",
//                     label: "Departments",
//                     description: "Teams and departments in your branch",
//                     icon: Building2,
//                     color: "#4f46e5",
//                   },
//                 ]
//               : []),
//             ...(user?.branch_id
//               ? [
//                   {
//                     key: "branches",
//                     label: isBranchManager ? "Branch & gates" : "Branch details",
//                     description: "Offices, gates, and branch access scope",
//                     icon: GitBranch,
//                     color: "#0f766e",
//                   },
//                 ]
//               : []),
//           ];

//       if (organizationItems.length > 0) {
//         groups.push({ label: "My organization", items: organizationItems });
//       }
//     }

//     if (!isBillingOnly) {
//       const isAdminPersona = isOrgAdmin || isBranchManager;
//       const mandatePending = Boolean(isAdminPersona && user?.recovery_mandate_pending);
//       groups.push({
//         label: "My account",
//         items: [
//           {
//             key: "profile",
//             label: "Profile",
//             description: "Your name, contact, and personal details",
//             icon: User,
//             color: "#701a40",
//           },
//           {
//             key: "recovery",
//             label: "Recover your account",
//             description: "Keep access to your account with recovery options",
//             icon: KeyRound,
//             color: "#b45309",
//             badge: mandatePending ? "Required" : undefined,
//           },
//         ],
//       });
//     }

//     if (!isBillingOnly) {
//       const securityItems = [
//         {
//           key: "password",
//           label: "Password",
//           description: "Update your sign-in password",
//           icon: Lock,
//           color: "#b45309",
//         },
//         {
//           key: "authentication",
//           label: "Authentication",
//           description: "Two-factor authentication and authenticator app",
//           icon: ShieldCheck,
//           color: "#4338ca",
//         },
//         {
//           key: "devices",
//           label: "Devices & sessions",
//           description: "Devices and active sessions on your account",
//           icon: Laptop,
//           color: "#0f766e",
//         },
//       ];
//       if (!isSuperAdmin) {
//         securityItems.push({
//           key: "calendar",
//           label: "Google Calendar",
//           description: "Connect and manage your Google Calendar",
//           icon: CalendarDays,
//           color: "#2563eb",
//         });
//       }
//       groups.push({
//         label: isSuperAdmin ? "Security" : "Security & connections",
//         items: securityItems,
//       });
//     }

//     if (!isSuperAdmin && !isBillingOnly) {
//       groups.push({
//         label: "Help & support",
//         items: [
//           {
//             key: "feedback",
//             label: "Feedback & Reviews",
//             description: "Share feedback and review your ratings",
//             icon: MessageSquareText,
//             color: "#0891b2",
//           },
//           {
//             key: "videos",
//             label: "YouTube Videos",
//             description: "Watch tutorials and product walkthroughs",
//             icon: Video,
//             color: "#dc2626",
//           },
//           {
//             key: "faq",
//             label: "FAQ",
//             description: "Answers to frequently asked questions",
//             icon: CircleHelp,
//             color: "#0f766e",
//           },
//           {
//             key: "expert",
//             label: "Talk to an Expert",
//             description: "Book a session with a product expert",
//             icon: Headset,
//             color: "#7c3aed",
//           },
//         ],
//       });
//     }

//     return groups;
//   }, [
//     isBillingOnly,
//     isBranchManager,
//     isOrgAdmin,
//     isSuperAdmin,
//     user?.branch_id,
//     user?.recovery_mandate_pending,
//   ]);

//   const initialSection = isBillingOnly
//     ? "billing"
//     : searchParams.get("section") === "upgrade" && isOrgAdmin
//       ? "upgrade"
//     : searchParams.get("section") === "billing" && isOrgAdmin
//       ? "billing"
//       : searchParams.has("status") && !isSuperAdmin
//         ? "calendar"
//         : settingsGroups.find((group) => group.items.length > 0)?.items[0]?.key ?? "profile";

//   const [active, setActive] = useState(initialSection);

//   useEffect(() => {
//     const requestedSection = searchParams.get("section");
//     if (requestedSection === "upgrade" && isOrgAdmin) {
//       setActive("upgrade");
//     } else if (requestedSection && settingsGroups.some((group) => group.items.some((item) => item.key === requestedSection))) {
//       setActive(requestedSection);
//     }
//   }, [searchParams, settingsGroups, isOrgAdmin]);

//   const SECTION_MAP = {
//     organization: <OrganizationSettings />,
//     departments: <DepartmentsSettings />,
//     admins: <AdminsSettings />,
//     checkin: <CheckInRulesPage />,
//     branches: <BranchManagement />,
//     profile: <Profile />,
//     recovery: <RecoveryAccountSettings />,
//     password: <ChangePassword />,
//     calendar: <GoogleCalendarSettings />,
//     authentication: <AuthenticatorSettings />,
//     devices: <DeviceSessionsSettings />,
//     billing: (
//       <SubscriptionPage
//         embedded
//         view="billing"
//         onUpgradeClick={() => {
//           setActive("upgrade");
//           setSearchParams({ section: "upgrade" });
//         }}
//       />
//     ),
//     usage: (
//       <SubscriptionPage
//         embedded
//         view="usage"
//         onUpgradeClick={() => {
//           setActive("upgrade");
//           setSearchParams({ section: "upgrade" });
//         }}
//       />
//     ),
//     upgrade: <SubscriptionPage embedded view="upgrade" />,
//     feedback: <FeedbackReviewsPage />,
//     videos: <YouTubeVideosPage />,
//     faq: <FaqPage />,
//     expert: <TalkToExpertPage />,
//   };

//   const isShowingDetailView = searchParams.has("section") || isBillingOnly;

//   return (
//     <section>
//       <AdminSubHeader
//         showBack={!isBillingOnly}
//         to={user?.role === "super_admin" ? "/admin" : user?.role === "admin" ? "/org" : "/user"}
//         heading="Settings"
//         subh={
//           isOrgAdmin
//             ? "Manage your account and organization settings."
//             : isSuperAdmin
//               ? "Manage your account and platform settings."
//               : "Manage your account settings."
//         }
//       />

//       <div className="px-4 pb-10 pt-6 sm:px-6 lg:px-10">
//         {isShowingDetailView ? (
//           <div className="mx-auto w-full max-w-5xl">
//             {!isBillingOnly && (
//               <button
//                 type="button"
//                 onClick={() => {
//                   setSearchParams({});
//                   const defaultSection = settingsGroups.find((group) => group.items.length > 0)?.items[0]?.key ?? "profile";
//                   setActive(defaultSection);
//                 }}
//                 className="mb-4 inline-flex items-center gap-1.5 rounded-lg py-1 pr-2 text-sm font-medium text-slate-600 transition hover:text-maroon focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/40"
//               >
//                 {/* Using ChevronRight rotated 180deg since ChevronLeft is not in your original imports */}
//                 <ChevronRight className="size-4 rotate-180" aria-hidden="true" />
//                 Back to settings
//               </button>
//             )}
//             <Suspense fallback={<div className="text-sm text-gray-500">Loading settings…</div>}>
//               {SECTION_MAP[active]}
//             </Suspense>
//           </div>
//         ) : (
//           <div className="mx-auto w-full max-w-5xl">
//             {settingsGroups.map((group) => (
//               <Section key={group.label} title={group.label}>
//                 {group.items.map((item) => (
//                   <SettingsTile
//                     key={item.key}
//                     item={item}
//                     onClick={() => {
//                       setActive(item.key);
//                       setSearchParams({ section: item.key });
//                     }}
//                   />
//                 ))}
//               </Section>
//             ))}
//           </div>
//         )}
//       </div>
//     </section>
//   );
// }