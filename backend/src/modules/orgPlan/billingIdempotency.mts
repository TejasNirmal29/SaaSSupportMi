import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import type { Prisma } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

/** Reserve a durable request key before invoking any provider mutation. */
export async function billingIdempotency(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "POST" || req.path.endsWith("/welcome/dismiss")) return next();
  try {
    const user = (req as AuthRequest).user;
    const organizationId = user.organizationId;
    const key = req.get("Idempotency-Key")?.trim();
    if (!organizationId || !key || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
      throw new AppError("A valid Idempotency-Key is required for billing actions.", 400);
    }
    const requestHash = crypto.createHash("sha256").update(JSON.stringify([user.id, req.method, req.originalUrl, req.body ?? {}])).digest("hex");
    const reservation = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 1))`;
      const existing = await tx.billingRequest.findUnique({ where: { organizationId_key: { organizationId, key } } });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new AppError("This idempotency key was used for a different request.", 409);
        if (existing.status !== "completed") throw new AppError("This billing request is in progress or needs reconciliation. Refresh Billing before retrying.", 409);
        return { existing };
      }
      const inProgress = await tx.billingRequest.findFirst({ where: { organizationId, status: { in: ["processing", "reconciliation_required"] } } });
      const recovery = /\/(?:verify|reconcile|abort|cancel)(?:\/|$)/.test(req.path);
      if (inProgress && !recovery) throw new AppError("Another billing request is pending reconciliation. Refresh Billing before retrying.", 409);
      const row = await tx.billingRequest.create({ data: { organizationId, key, requestHash } });
      return { row };
    });
    if ("existing" in reservation && reservation.existing) {
      return res.status(reservation.existing.responseStatus ?? 200).json(reservation.existing.response);
    }
    if (!("row" in reservation) || !reservation.row) throw new AppError("Could not reserve billing request.", 503);
    const id = reservation.row.id;
    const sendJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const status = res.statusCode;
      void prisma.billingRequest.update({ where: { id }, data: {
        status: status >= 500 ? "reconciliation_required" : "completed", responseStatus: status,
        response: JSON.parse(JSON.stringify(body)) as Prisma.InputJsonValue,
      } }).then(() => sendJson(body)).catch(() => {
        if (!res.headersSent) {
          res.status(503);
          sendJson({ success: false, message: "Billing response could not be recorded. Refresh Billing before retrying." });
        }
      });
      return res;
    }) as Response["json"];
    next();
  } catch (error) {
    next(error);
  }
}
