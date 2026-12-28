import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import Appconfig from "@/configs/main.mts";
import HttpResponse from "@/utils/response.mts";
import routes from "@/modules/main.mts";
import { globalRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import { globalErrorHandler } from "@/middlewares/error.middleware.mts";
import {
  startEscalationScheduler,
  stopEscalationScheduler,
} from "@/utils/escalation.scheduler.mts";
import { startSubscriptionEmailScheduler, stopSubscriptionEmailScheduler } from "@/utils/subscriptionEmail.scheduler.mts";
import { startTicketEmailScheduler, stopTicketEmailScheduler } from "@/utils/ticketEmail.outbox.mts";
import { getDbStatus, shutdownDb, prisma } from "@/lib/prisma.mts";
import { cleanupUploadOnError } from "@/middlewares/upload.mts";
import { syncBuiltInRolePermissions } from "@/lib/orgRoleSeed.mts";
import { log } from "console";

const env = process.env.NODE_ENV ?? "development";
const isRuntimeSecureEnv = env !== "development";
const usePrettyLogging = env === "development";
const safeRequestUrl = (value: unknown) => {
  const raw = typeof value === "string" ? value : "";
  const pathOnly = raw.split("?", 1)[0] || "/";
  return pathOnly;
};
log(` process.env.NODE_ENV: ${env}`);

if (isRuntimeSecureEnv && !process.env.CORS_ORIGIN) {
  throw new Error(
    "[server] CORS_ORIGIN must be set in production. " +
      "Refusing to start without explicit CORS configuration.",
  );
}

const app = express();
const { PORT } = Appconfig;
console.log(
  `[server] Starting with CORS_ORIGIN: ${process.env.CORS_ORIGIN ?? "*"} (SMTP configured: ${Boolean(process.env.SMTP_HOST)})`,
);

// Required behind nginx so rate-limit / req.ip use the real client address
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim())
    : true,
  credentials: true,
}));
app.use(express.json({
  limit: "1mb",
  verify: (req, _res, buffer) => {
    (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
  },
}));

app.use(
  (pinoHttp as any)({
    level: process.env.LOG_LEVEL ?? (isRuntimeSecureEnv ? "info" : "debug"),
    transport: usePrettyLogging
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,

    serializers: {
      req: (req: any) => ({
        id: req.id,
        method: req.method,
        url: safeRequestUrl(req.url),
        ip: req.remoteAddress,
      }),
      res: (res: any) => ({
        statusCode: res.statusCode,
      }),
    },
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.body.password",
        "req.body.oldPassword",
        "req.body.currentPassword",
        "req.body.token",
        "req.body.otp",
        "req.body.code",
        "req.body.mfaCode",
        "req.body.backupCode",
        "req.body.challenge",
        "req.body.newPassword",
        "req.body.confirmPassword",
      ],
      remove: true,
    },

    customProps: (req: any) => ({
      userId: (req as any).user?.id ?? "anonymous",
    }),

    customSuccessMessage: (req: any, res: any) =>
      `${req.method} ${safeRequestUrl(req.url)} → ${res.statusCode}`,
    customErrorMessage: (req: any, res: any) =>
      `${req.method} ${safeRequestUrl(req.url)} → ${res.statusCode} FAILED`,
  }),
);

app.use(globalRateLimiter);

// ─────────────────────────────────────────────────────────────────────────────
// Health check
//
// Hits the real DB connection, not just process uptime.
// Point your Docker HEALTHCHECK here:
//   HEALTHCHECK CMD curl -f http://localhost:PORT/api/v1/health || exit 1
// ─────────────────────────────────────────────────────────────────────────────

app.get(
  `${Appconfig.PREFIX.V1}${Appconfig.HEALTH_CHECK}`,
  async (_req, res) => {
    const db = await getDbStatus();

    if (db.status === "unhealthy") {
      // Keep failure details out of public responses; log server-side only.
      console.error("[health] DB unhealthy:", db.error);
      return res.status(503).json({
        success: false,
        message: "Service unhealthy",
        data: { db: { status: "unhealthy" } },
      });
    }

    // Do not expose pool internals publicly (useful to attackers).
    return HttpResponse.ok(
      res,
      { db: { status: "healthy" } },
      "API & Database healthy",
    );
  },
);

// ─────────────────────────────────────────────────────────────────────────────
// Application routes
// ─────────────────────────────────────────────────────────────────────────────

Object.entries(routes).forEach(([name, router]) => {
  app.use(`${Appconfig.PREFIX.V1}/${name}`, router);
  log(`[server] Route registered: ${Appconfig.PREFIX.V1}/${name}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// Fallback handlers
// ─────────────────────────────────────────────────────────────────────────────

app.use((_req, res) => HttpResponse.notFound(res, "Route not found"));
app.use(cleanupUploadOnError);
app.use(globalErrorHandler);

// ─────────────────────────────────────────────────────────────────────────────
// Server start
// ─────────────────────────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[server] Listening on http://localhost:${PORT}`);
  console.log(`[server] Environment: ${process.env.NODE_ENV ?? "development"}`);

  // E2E tests use a disposable database and must not dispatch background mail.
  if (!(env === "test" && process.env.E2E_DISABLE_BACKGROUND_JOBS === "true")) {
    try {
      startEscalationScheduler();
      startSubscriptionEmailScheduler();
      startTicketEmailScheduler();
      console.log("[scheduler] Escalation scheduler started.");
    } catch (err) {
      console.error("[scheduler] FATAL — could not start:", err);
      process.exit(1);
    }
  }

  // Idempotent: merge new permission keys (e.g. branches:*) onto built-in roles.
  // Non-blocking — failures must not take the API down.
  void (async () => {
    try {
      const orgs = await prisma.organization.findMany({ select: { id: true } });
      for (const org of orgs) {
        await prisma.$transaction(async (tx) => {
          await syncBuiltInRolePermissions(tx, org.id);
        });
      }
      if (orgs.length) {
        console.log(
          `[permissions] Built-in role permissions synced for ${orgs.length} org(s)`,
        );
      }
    } catch (err) {
      console.error("[permissions] Built-in role sync failed:", err);
    }
  })();
});

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown
//
// docker stop sends SIGTERM, then waits 10 s before sending SIGKILL.
// Our goal: flush the DB cleanly inside that window.
//
// Shutdown order:
//   1. Guard against double-execution (SIGTERM + SIGINT can both fire)
//   2. Start 8 s emergency brake (fires before Docker's 10 s SIGKILL)
//   3. Stop background jobs  → no new work is created
//   4. Close HTTP server     → no new requests accepted
//   5. Disconnect DB         → flush Prisma + drain pg pool
//   6. Exit cleanly
//

let _isShuttingDown = false;

async function handleGracefulShutdown(signal: string): Promise<void> {
  // Guard: SIGTERM + SIGINT can both fire (e.g. docker stop while dev
  // also hits Ctrl+C in the terminal). Only the first signal runs the
  // full sequence — the second logs a warning and returns immediately.
  if (_isShuttingDown) {
    console.warn(
      `[system] ${signal} received — shutdown already in progress, ignoring.`,
    );
    return;
  }
  _isShuttingDown = true;

  console.log(`\n[system] ${signal} received — starting shutdown...`);

  // Emergency brake: fires at 8 s, safely inside Docker's 10 s SIGKILL window.
  // .unref() prevents this timer from keeping the event loop alive after a
  // clean shutdown — the process exits naturally without waiting for the timer.
  const forceExit = setTimeout(() => {
    console.error("[system] Shutdown timed out at 8 s. Forcing exit.");
    process.exit(1);
  }, 8_000);
  forceExit.unref();

  try {
    // Step 1 — Stop background jobs. No new escalation tasks can be queued.
    stopEscalationScheduler();
    stopSubscriptionEmailScheduler();
    console.log("[system] Scheduler stopped.");

    // Step 2 — Stop accepting new HTTP connections.
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    console.log("[system] HTTP server closed.");

    // Step 3 — Disconnect DB. Safe now that HTTP is fully down.
    await shutdownDb();

    // Clean exit — cancel the emergency brake first.
    clearTimeout(forceExit);
    console.log("[system] Shutdown complete.");
    process.exit(0);
  } catch (err) {
    console.error("[system] Error during shutdown:", err);
    process.exit(1);
  }
}

// Single source of truth for all signal handling.
// prisma.mts registers NO listeners — all process lifecycle is owned here.
process.on("SIGTERM", () => handleGracefulShutdown("SIGTERM"));
process.on("SIGINT", () => handleGracefulShutdown("SIGINT"));

// ─────────────────────────────────────────────────────────────────────────────
// Unhandled error safety net
//
// Without these, Node logs the error but keeps running — in a state where
// you don't know what is broken. In Docker, a crashed-but-running process
// is worse than a stopped one because the health check may still pass.
// These handlers make any unhandled async failure a hard crash, which
// triggers a Docker restart and a clean recovery.
// ─────────────────────────────────────────────────────────────────────────────

process.on("unhandledRejection", (reason) => {
  console.error("[system] Unhandled promise rejection:", reason);
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  console.error("[system] Uncaught exception:", err);
  process.exit(1);
});

export default app;
