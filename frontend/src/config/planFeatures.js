/** Public pricing catalog — storage stored as MB, displayed as GB */

export const SUPPORT_TIER_OPTIONS = [
  { value: "48h", label: "48/hrs Support" },
  { value: "24h", label: "24/hrs Support" },
  { value: "8x5", label: "8/5 Dedicated Support" },
  { value: "custom", label: "Customized Support" },
];

export const PLAN_FEATURE_DEFS = [
  {
    key: "featureTicketing",
    label: "Ticketing Tool",
    group: "Core",
    baseline: true,
  },
  {
    key: "featureAssignAgents",
    label: "Assign Users",
    group: "Core",
    baseline: true,
  },
  {
    key: "featureEmailNotifications",
    label: "Email Notifications",
    group: "Platform",
    baseline: true,
  },
  {
    key: "featureAuditLogs",
    label: "Audit Logs",
    group: "Platform",
    baseline: false,
  },
  {
    key: "featureRbac",
    label: "Role-Based Access",
    group: "Security",
    baseline: true,
  },
  {
    key: "featureMfa",
    label: "MFA (Multi Factor Authentication)",
    group: "Security",
    baseline: true,
  },
  {
    key: "featureReports",
    label: "Performance & Report",
    group: "Analytics",
    baseline: true,
  },
  {
    key: "featureSla",
    label: "SLA Management",
    group: "Service",
    baseline: false,
  },
  {
    key: "featureMultiBranch",
    label: "Multi-Branch Management",
    group: "Core",
    baseline: true,
  },
  {
    key: "featureLiveChat",
    label: "Live Chat",
    group: "Service",
    baseline: false,
  },
];

/** Session feature keys (JWT) ↔ plan boolean fields */
export const SESSION_FEATURE_KEYS = [
  "ticketing",
  "assignAgents",
  "emailNotifications",
  "auditLogs",
  "rbac",
  "reports",
  "sla",
  "mfa",
  "multiBranch",
  "liveChat",
];

export function formatSupportTier(tier) {
  const found = SUPPORT_TIER_OPTIONS.find((o) => o.value === tier);
  return found?.label ?? tier ?? "—";
}

/** Display helper: MB from API → human GB label */
export function formatStorageFromMb(mb) {
  if (mb == null) return "Customized";
  const gb = mb / 1024;
  if (gb >= 1024) return `${Math.round((gb / 1024) * 10) / 10} TB Secure Storage`;
  const rounded = Number.isInteger(gb) ? gb : Math.round(gb * 10) / 10;
  return `${rounded} GB Secure Storage`;
}

export function mbToGbInput(mb) {
  if (mb == null || mb === undefined) return undefined;
  return mb / 1024;
}

export function gbInputToMb(gb) {
  if (gb == null || gb === undefined || gb === "") return null;
  return Math.round(Number(gb) * 1024);
}

export function formatLimit(value, { unlimitedLabel = "Unlimited", suffix = "" } = {}) {
  if (value == null) return unlimitedLabel;
  return `${value}${suffix}`;
}

export function planFeatureBullets(plan) {
  if (!plan) return [];
  const bullets = [
    `Users: ${formatLimit(plan.maxAgents)}`,
    `Super Admins: ${formatLimit(plan.maxOrgAdmins, { unlimitedLabel: "Customized" })}`,
    `Tickets/month: ${formatLimit(plan.maxTicketsMonth)}`,
    `Customers: ${formatLimit(plan.maxContacts, { unlimitedLabel: "1000+" })}`,
  ];

  for (const def of PLAN_FEATURE_DEFS) {
    if (plan[def.key]) bullets.push(def.label);
  }

  bullets.push(formatSupportTier(plan.supportTier));
  bullets.push(formatStorageFromMb(plan.storageMb));
  return bullets;
}
