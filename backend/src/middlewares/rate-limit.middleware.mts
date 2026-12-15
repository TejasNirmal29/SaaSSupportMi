import rateLimit from "express-rate-limit";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";

type RateLimitedRequest = Request & { rateLimitIdentityKey?: string };

const DEFAULT_RATE_LIMIT_MAX = 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

function positiveLimit(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const anonymousRateLimit = positiveLimit(
  process.env.RATE_LIMIT_MAX,
  DEFAULT_RATE_LIMIT_MAX,
);
const vendorAccessRateLimit = positiveLimit(
  process.env.VENDOR_ACCESS_RATE_LIMIT_MAX,
  60,
);
const authenticatedRateLimit = positiveLimit(
  process.env.AUTHENTICATED_RATE_LIMIT_MAX,
  anonymousRateLimit,
);

/**
 * Extracts authenticated actor identity from Authorization bearer token if present and valid.
 * Allows authenticated users sharing the same office public IP (NAT) to receive independent
 * rate limit counters, preventing false-positive HTTP 429 lockouts.
 */
export function resolveClientIdentityKey(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const secret = process.env.JWT_SECRET;
        if (!secret) throw new Error("JWT signing secret is not configured");
        const decoded = jwt.verify(token, secret, {
          algorithms: ["HS256"],
          issuer: "saassupportmi",
          audience: "saassupportmi-api",
        }) as { id?: unknown; organizationId?: unknown; role?: unknown };
        if (typeof decoded.id === "string" && decoded.id.trim()) {
          if (decoded.role === "PLATFORM_SUPER_ADMIN") return `platform:${decoded.id}`;
          if (typeof decoded.organizationId === "string" && decoded.organizationId.trim()) {
            return `user:${decoded.organizationId}:${decoded.id}`;
          }
        }
      } catch {
        // Fall back to IP if token is malformed
      }
    }
  }
  return req.ip ?? req.socket.remoteAddress ?? "anonymous";
}

/**
 * Global API rate limiter:
 * - Uses identity-based keys only for cryptographically verified, unexpired access JWTs.
 *   Invalid, expired, malformed, and non-access tokens fall back to the client IP bucket.
 * - Uses IP-based key for unauthenticated / anonymous requests to defend against external scraping/abuse.
 * - Standard headers and draft-7 compliant Retry-After.
 */
export const globalRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: (req) => {
    const identityKey = (req as RateLimitedRequest).rateLimitIdentityKey;
    return identityKey?.startsWith("user:") || identityKey?.startsWith("platform:")
      ? authenticatedRateLimit
      : anonymousRateLimit;
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const identityKey = resolveClientIdentityKey(req);
    (req as RateLimitedRequest).rateLimitIdentityKey = identityKey;
    return identityKey;
  },
  handler: (req, res) => {
    const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
    const retryAfter = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : 1;
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      success: false,
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Please try again after the rate limit window resets.",
      retryAfter,
    });
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX ?? "30"),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts, please try again in 15 minutes.",
  },
});

/** Anonymous ticket status lookup */
export const publicTrackRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.PUBLIC_TRACK_RATE_LIMIT_MAX ?? "20"),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many tracking requests, please try again later.",
  },
});

/** Token checks for external vendor links get a separate, higher allowance.
 * OTP requests and verification remain on the stricter auth limiter.
 */
export const vendorAccessRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: vendorAccessRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "TOO_MANY_REQUESTS",
    message: "Too many secure link checks. Please try again later.",
  },
});
