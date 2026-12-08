import type { Role, SuperAdminLevel, TicketVisibility } from "@prisma/client.ts";

export interface IAuthUserWithPassword {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  superAdminLevel: SuperAdminLevel | null;
  isSystemAdmin: boolean;
  isActive: boolean;
  tokenVersion: number;
  mustSetPassword: boolean;
  organizationId: string | null;
  employeeId: string | null;
  city: string | null;
  address: string | null;
  joinDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  passwordHash: string;
  organization?: {
    name: string;
  } | null;

  orgRole?: {
    id: string;
    name: string;
    slug: string;
    permissions: string[];
    ticketVisibility?: TicketVisibility;
    portalAccess?: boolean;
    baseRole?: Role;
  } | null;
}

export interface IAdminAuthUser extends Omit<
  IAuthUserWithPassword,
  "passwordHash"
> {
  planCode?: string | null;
  features?: {
    ticketing: boolean;
    assignAgents: boolean;
    emailNotifications: boolean;
    auditLogs: boolean;
    rbac: boolean;
    reports: boolean;
    sla: boolean;
    mfa: boolean;
    multiBranch: boolean;
    liveChat: boolean;
  } | null;
  orgRoleId?: string | null;
  orgRoleName?: string | null;
  orgRoleSlug?: string | null;
  permissions?: string[];
  ticketVisibility?: TicketVisibility | null;
}

export interface TechnicianClockLogResult {
  id: string;
  clockIn: Date;
  date: Date;
}

export interface LoginResult {
  token: string;
  user: IAdminAuthUser;
  greeting: string;
}

export interface TechnicianLoginResult {
  token: string;
  user: {
    id: string;
    employeeId: string;
    /** @deprecated Use employeeId */
    techId: string;
    name: string;
    role: string;
    organizationId: string;
    planCode: string | null;
    features: { reports: boolean; sla: boolean; mfa: boolean; ticketing?: boolean; assignAgents?: boolean; emailNotifications?: boolean; auditLogs?: boolean; rbac?: boolean; multiBranch?: boolean; liveChat?: boolean } | null;
    orgRoleId?: string | null;
    orgRoleName?: string | null;
    orgRoleSlug?: string | null;
    permissions?: string[];
    ticketVisibility?: TicketVisibility | null;
  };
  clockLog?: TechnicianClockLogResult;
  clockedIn: boolean;
}

export interface ForgotPasswordResult {
  message: string;
}
export interface ResetPasswordResult {
  message: string;
}
export interface ChangePasswordResult {
  message: string;
}
export interface ClockOutResult {
  clockOut: Date;
  hoursWorked: number;
}
