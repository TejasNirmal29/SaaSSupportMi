import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { Role, SuperAdminLevel } from "@prisma/client.ts";

const { TokenExpiredError, JsonWebTokenError, NotBeforeError } = jwt;

// ─── Typed errors ─────────────────────────────────────────────────────────────
export class TokenExpiredAuthError extends Error {
  constructor() {
    super("Token has expired");
    this.name = "TokenExpiredAuthError";
  }
}

export class TokenInvalidAuthError extends Error {
  constructor(reason?: string) {
    super(reason ?? "Token is invalid");
    this.name = "TokenInvalidAuthError";
  }
}

export interface PlanFeatures {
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
}

// ─── Payload ──────────────────────────────────────────────────────────────────
export interface JWTPayload {
  id: string;
  name: string;
  role: Role;
  isSystemAdmin: boolean;
  superAdminLevel: SuperAdminLevel | null;
  tokenVersion: number;
  sessionId?: string;
  /** null only for PLATFORM_SUPER_ADMIN */
  organizationId: string | null;
  planCode: string | null;
  features: PlanFeatures | null;
  /** Org-defined RBAC */
  orgRoleId: string | null;
  orgRoleName: string | null;
  orgRoleSlug: string | null;
  permissions: string[];
  /** Ticket visibility from OrgRole */
  ticketVisibility: import("@prisma/client.ts").TicketVisibility | null;
}

export interface PasswordResetTokenPayload {
  sub: string;
  email: string;
  type: "password_reset";
  actorType: "USER" | "TECHNICIAN"; // TECHNICIAN = legacy alias (verify only)
  /** Bound to user.tokenVersion — invalidated after use / other session rotate */
  tokenVersion: number;
  recoveryEmailVersion?: number;
}

const DURATION_RE = /^\d+(\s*(s|m|h|d|w|y))?$/i;

function assertDuration(name: string, value: string): string {
  const trimmed = value.trim();
  if (!DURATION_RE.test(trimmed)) {
    throw new Error(`${name} value "${value}" is not a valid duration.`);
  }
  return trimmed;
}

/** Human label for PASSWORD_RESET_EXPIRATION (e.g. "15 minutes"). */
export function passwordResetExpiryLabel(): string {
  const raw = process.env.PASSWORD_RESET_EXPIRATION ?? "15m";
  const m = /^(\d+)\s*(s|m|h|d)?$/i.exec(raw.trim());
  if (!m) return raw;
  const n = Number(m[1]);
  const unit = (m[2] ?? "m").toLowerCase();
  const plural = n === 1 ? "" : "s";
  if (unit === "s") return `${n} second${plural}`;
  if (unit === "h") return `${n} hour${plural}`;
  if (unit === "d") return `${n} day${plural}`;
  return `${n} minute${plural}`;
}

// ─── Config (resolved once at module load) ────────────────────────────────────
function resolveConfig(): { secret: string; expiresIn: string } {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not defined.");
  return {
    secret,
    expiresIn: assertDuration(
      "JWT_EXPIRATION",
      process.env.JWT_EXPIRATION ?? "8h",
    ),
  };
}

function resolvePasswordResetConfig(): { secret: string; expiresIn: string } {
  const secret = process.env.PASSWORD_RESET_SECRET;
  if (!secret) {
    throw new Error(
      "PASSWORD_RESET_SECRET is not defined. Use a long random value distinct from JWT_SECRET.",
    );
  }
  if (secret === process.env.JWT_SECRET) {
    throw new Error(
      "PASSWORD_RESET_SECRET must be different from JWT_SECRET.",
    );
  }
  return {
    secret,
    expiresIn: assertDuration(
      "PASSWORD_RESET_EXPIRATION",
      process.env.PASSWORD_RESET_EXPIRATION ?? "15m",
    ),
  };
}

const config = resolveConfig();
const passwordResetConfig = resolvePasswordResetConfig();

const JWT_ISSUER = "saassupportmi";
const JWT_AUDIENCE = "saassupportmi-api";

const BASE_OPTIONS: SignOptions = {
  expiresIn: config.expiresIn as SignOptions["expiresIn"],
  algorithm: "HS256",
  issuer: JWT_ISSUER,
  audience: JWT_AUDIENCE,
};

// ─── Service ──────────────────────────────────────────────────────────────────
class JWTService {
  public static sign(payload: JWTPayload): string {
    return jwt.sign(payload as object, config.secret, BASE_OPTIONS);
  }

  public static verify(token: string): JWTPayload {
    try {
      return jwt.verify(token, config.secret, {
        algorithms: ["HS256"],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      }) as JWTPayload;
    } catch (err) {
      if (err instanceof TokenExpiredError) throw new TokenExpiredAuthError();
      if (err instanceof NotBeforeError)
        throw new TokenInvalidAuthError("Token not yet valid");
      if (err instanceof JsonWebTokenError)
        throw new TokenInvalidAuthError(
          (err as InstanceType<typeof JsonWebTokenError>).message,
        );
      throw err;
    }
  }

  public static signPasswordResetToken(payload: {
    userId: string;
    email: string;
    actorType: "USER";
    tokenVersion: number;
    recoveryEmailVersion?: number;
  }): string {
    return jwt.sign(
      {
        sub: payload.userId,
        email: payload.email,
        type: "password_reset",
        actorType: payload.actorType,
        tokenVersion: payload.tokenVersion,
        ...(payload.recoveryEmailVersion === undefined ? {} : { recoveryEmailVersion: payload.recoveryEmailVersion }),
      } satisfies PasswordResetTokenPayload,
      passwordResetConfig.secret,
      {
        expiresIn: passwordResetConfig.expiresIn as SignOptions["expiresIn"],
        algorithm: "HS256",
        issuer: JWT_ISSUER,
        audience: "saassupportmi-password-reset",
      },
    );
  }

  public static verifyPasswordResetToken(
    token: string,
  ): PasswordResetTokenPayload {
    try {
      const decoded = jwt.verify(token, passwordResetConfig.secret, {
        algorithms: ["HS256"],
        issuer: JWT_ISSUER,
        audience: "saassupportmi-password-reset",
      }) as PasswordResetTokenPayload;

      if (decoded.type !== "password_reset") {
        throw new TokenInvalidAuthError("Invalid token type");
      }
      if (typeof decoded.tokenVersion !== "number") {
        throw new TokenInvalidAuthError("Invalid reset token");
      }

      return decoded;
    } catch (err) {
      if (err instanceof TokenExpiredError) throw new TokenExpiredAuthError();
      if (err instanceof NotBeforeError)
        throw new TokenInvalidAuthError("Token not yet valid");
      if (err instanceof JsonWebTokenError) {
        throw new TokenInvalidAuthError(
          (err as InstanceType<typeof JsonWebTokenError>).message,
        );
      }
      throw err;
    }
  }
}

export default JWTService;
