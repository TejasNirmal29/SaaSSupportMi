import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client.ts";
import pg from "pg";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type DbHealthStatus =
  | {
      status: "healthy";
      latency: string;
      pool: { total: number; idle: number; waiting: number };
    }
  | { status: "unhealthy"; error: string };

// ─────────────────────────────────────────────────────────────────────────────
// Env validation
// Fail at module load — not at first query. If DATABASE_URL is missing,
// the process should never start.
// ─────────────────────────────────────────────────────────────────────────────

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "[prisma] DATABASE_URL is not set. Check your .env or Docker environment.",
  );
}

const env = process.env.NODE_ENV ?? "development";
const isRuntimeSecureEnv = env === "staging" || env === "production";
const isQuietLogEnv = isRuntimeSecureEnv || env === "test";

// ─────────────────────────────────────────────────────────────────────────────
// Connection pool
//
// One pg.Pool shared between the Prisma adapter and raw diagnostic queries.
// Centralising here means one place to tune, one place to drain on shutdown.
// ─────────────────────────────────────────────────────────────────────────────

const { Pool } = pg;

function resolvePoolSsl(): false | { rejectUnauthorized: boolean; ca?: string } {
  if (process.env.DB_SSL !== "true") return false;

  // Prefer explicit CA when provided (managed Postgres / RDS / Cloud SQL).
  const ca = process.env.DB_SSL_CA?.trim();
  const allowInsecure =
    process.env.DB_SSL_REJECT_UNAUTHORIZED === "false" && !isRuntimeSecureEnv;

  if (isRuntimeSecureEnv && allowInsecure) {
    throw new Error(
      "[prisma] DB_SSL_REJECT_UNAUTHORIZED=false is not allowed in staging/production.",
    );
  }

  if (allowInsecure) {
    console.warn(
      "[prisma] DB TLS certificate verification is disabled (dev only).",
    );
    return { rejectUnauthorized: false };
  }

  return ca
    ? { rejectUnauthorized: true, ca }
    : { rejectUnauthorized: true };
}

export const pool = new Pool({
  connectionString: databaseUrl,
  // Prisma maps PostgreSQL TIMESTAMP (without time zone) values as UTC.
  // Keep server/session defaults such as Asia/Calcutta from shifting outbox,
  // expiry, SLA and audit timestamps when they are read back by the app.
  options: "-c timezone=UTC",
  max: parseInt(process.env.DB_POOL_MAX ?? "10", 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: resolvePoolSsl(),
});

// Surface idle-client errors instead of swallowing them silently.
pool.on("error", (err) => {
  console.error("[db] Unexpected pool error:", err);
});

// ─────────────────────────────────────────────────────────────────────────────
// Prisma client
// ─────────────────────────────────────────────────────────────────────────────

const adapter = new PrismaPg(pool as any);

export const prisma = new PrismaClient({
  adapter,
  omit: { user: { mfaSecret: true, mfaPending: true }, mfaBackupCode: { codeHash: true } },
  log: isQuietLogEnv
    ? ["warn", "error"]
    : ["warn", "error"],
});

// ─────────────────────────────────────────────────────────────────────────────
// Shutdown
//
// This module owns DB lifecycle — it exposes shutdownDb() and nothing else.
// Signal handling lives exclusively in index.mts.
// Do NOT register process.on() here: doing so causes double-execution races.
//
// Shutdown order matters:
//   1. prisma.$disconnect() — releases Prisma's hold on pool connections
//   2. pool.end()           — drains the underlying pg pool
//
// Swapping this order causes pool.end() to close connections Prisma still
// thinks it owns, which throws on return.
// ─────────────────────────────────────────────────────────────────────────────

let _isShuttingDown = false;

/**
 * Cleanly disconnects Prisma then drains the pg pool.
 *
 * Idempotent: safe to call more than once — subsequent calls are no-ops
 * with a warning log so double-calls are visible in production traces.
 *
 * Throws on failure so the caller (index.mts) can decide how to exit.
 */
export async function shutdownDb(): Promise<void> {
  if (_isShuttingDown) {
    console.warn("[db] shutdownDb() called more than once — ignoring.");
    return;
  }
  _isShuttingDown = true;

  try {
    console.log("[db] Disconnecting Prisma...");
    await prisma.$disconnect();

    console.log("[db] Draining pg pool...");
    await pool.end();

    console.log("[db] All connections closed.");
  } catch (err) {
    console.error("[db] Error during shutdown:", err);
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Health check
//
// Returns a typed snapshot including pool stats and round-trip latency.
// Used by the /health endpoint. Never throws — always returns a status object.
// ─────────────────────────────────────────────────────────────────────────────

export async function getDbStatus(): Promise<DbHealthStatus> {
  const start = Date.now();

  try {
    await prisma.$executeRawUnsafe("SELECT 1");

    return {
      status: "healthy",
      latency: `${Date.now() - start}ms`,
      pool: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
      },
    };
  } catch (error) {
    console.error("[db] Health check failed:", error);
    return { status: "unhealthy", error: String(error) };
  }
}
