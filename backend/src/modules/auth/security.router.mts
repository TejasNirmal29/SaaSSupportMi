import { logCompletedLogin } from "./loginAudit.mts";
import { Router } from "express";
import { z } from "zod";
import auth, { requireSystemAdmin } from "@/middlewares/authMiddleware.mts";
import { authRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import { validate } from "@/lib/validator.mts";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import { changeMfa, securityStatus, verifyLoginChallenge, logoutAllSessions, cancelMfaSetup, refreshMfaToken, canEnrollMfa,
  requestMfaRecovery, reenrollment, regenerateBackupCodes } from "./security.mts";
import { approveMfaRecovery, listMfaRecoveryRequests } from "./mfaRecovery.mts";
import { recoveryStatus, requestRecoveryEmail, verifyRecoveryEmail } from "./recoveryEmail.mts";

export const securityRouter = Router();
securityRouter.post("/verify", authRateLimiter, validate(z.object({ challenge: z.string().max(4000),
  code: z.string().regex(/^\d{6}$/).optional(), backupCode: z.string().max(64).optional(),
}).refine(v => Boolean(v.code) !== Boolean(v.backupCode), "Provide one verification code")), asyncHandler(async (req,res) => {
  res.set("Cache-Control", "no-store");
  const result = await verifyLoginChallenge(req.body.challenge, req.body.code || req.body.backupCode, Boolean(req.body.backupCode));
  await logCompletedLogin(result.token, req.ip);
  HttpResponse.ok(res, result, "Login successful");
}));
securityRouter.post("/mfa-recovery/request", authRateLimiter, validate(z.object({ challenge: z.string().max(4000) })), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  await requestMfaRecovery(req.body.challenge);
  HttpResponse.ok(res, { requested: true });
}));
securityRouter.post("/mfa-recovery/enroll", authRateLimiter, validate(z.object({ challenge: z.string().max(4000),
  code: z.string().regex(/^\d{6}$/).optional(), setupId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).refine(v => Boolean(v.code) === Boolean(v.setupId), "Code and setup ID must be provided together")), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const result = await reenrollment(req.body.challenge, req.body.code, req.body.setupId);
  if ("token" in result && result.token) await logCompletedLogin(result.token, req.ip);
  HttpResponse.ok(res, result);
}));
securityRouter.use(auth);
function recoveryIdentity(req: import("express").Request) {
  const { id, organizationId, sessionId, role } = req.user;
  if (!organizationId || !sessionId || (role !== "ORG_ADMIN" && role !== "EMPLOYEE"))
    throw new AppError("Organization account required", 403);
  return { id, organizationId, sessionId };
}
securityRouter.get("/recovery", asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { id, organizationId } = recoveryIdentity(req);
  HttpResponse.ok(res, await recoveryStatus(id, organizationId));
}));
securityRouter.post("/recovery/request", authRateLimiter, validate(z.object({
  email: z.string().trim().toLowerCase().max(254).email(), password: z.string().min(1).max(72),
  mfaCode: z.string().regex(/^\d{6}$/).optional(),
})), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { id, organizationId, sessionId } = recoveryIdentity(req);
  const result = await requestRecoveryEmail(id, organizationId, sessionId,
    req.body.email, req.body.password, req.body.mfaCode);
  await AuditService.log({ action: AuditAction.USER_UPDATED, entityType: "User", entityId: id,
    actorName: req.user.name, actorType: ActorType.USER, performedByUserId: id, organizationId,
    ipAddress: req.ip, detail: { event: "recovery_email_requested" } });
  HttpResponse.ok(res, result);
}));
securityRouter.post("/recovery/verify", authRateLimiter, validate(z.object({
  challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/),
})), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { id, organizationId, sessionId } = recoveryIdentity(req);
  const result = await verifyRecoveryEmail(id, organizationId, sessionId, req.body.challengeId, req.body.code);
  await AuditService.log({ action: AuditAction.USER_UPDATED, entityType: "User", entityId: id,
    actorName: req.user.name, actorType: ActorType.USER, performedByUserId: id, organizationId,
    ipAddress: req.ip, detail: { event: "recovery_email_verified" } });
  HttpResponse.ok(res, result);
}));
securityRouter.get("/", asyncHandler(async (req,res) => {
  res.set("Cache-Control", "no-store");
  HttpResponse.ok(res, { ...await securityStatus(req.user.id), canSetup: canEnrollMfa(req.user.role, req.user.features) });
}));
securityRouter.post("/mfa/backup-codes", authRateLimiter, validate(z.object({ password: z.string().min(1).max(72),
  code: z.string().regex(/^\d{6}$/) })), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!req.user.sessionId) throw new AppError("Please sign in again", 401);
  HttpResponse.ok(res, { backupCodes: await regenerateBackupCodes(req.user.id, req.user.sessionId, req.body.password, req.body.code) });
}));
securityRouter.get("/mfa-recovery/requests", requireSystemAdmin, asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { organizationId } = recoveryIdentity(req);
  HttpResponse.ok(res, await listMfaRecoveryRequests(organizationId));
}));
securityRouter.post("/mfa-recovery/requests/:id/approve", requireSystemAdmin, authRateLimiter,
  validate(z.object({ id: z.string().cuid() }), "params"), validate(z.object({
  password: z.string().min(1).max(72), code: z.string().regex(/^\d{6}$/),
  identityVerified: z.literal(true), verificationRef: z.string().trim().min(4).max(100),
})), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { id, organizationId, sessionId } = recoveryIdentity(req);
  await approveMfaRecovery(organizationId, id, sessionId, String(req.params.id), req.body.password, req.body.code, req.body.verificationRef);
  await AuditService.log({ action: AuditAction.USER_UPDATED, entityType: "MfaRecoveryRequest", entityId: String(req.params.id),
    actorName: req.user.name, actorType: ActorType.USER, performedByUserId: id, organizationId, ipAddress: req.ip,
    detail: { event: "mfa_recovery_approved" } });
  HttpResponse.ok(res, { approved: true });
}));
securityRouter.post("/mfa", authRateLimiter, validate(z.object({
  action: z.enum(["setup","enable","disable"]), password: z.string().min(1).max(72).optional(),
  code: z.string().regex(/^\d{6}$/).optional(), setupId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).superRefine((v, ctx) => {
  if (v.action !== "enable" && !v.password) ctx.addIssue({ code: "custom", message: "Password required" });
  if (v.action === "enable" && !v.setupId) ctx.addIssue({ code: "custom", message: "Setup ID required" });
  if (v.action !== "setup" && !v.code) ctx.addIssue({ code: "custom", message: "Authenticator code required" });
})), asyncHandler(async (req,res) => {
  res.set("Cache-Control", "no-store");
  if (!req.user.sessionId || typeof req.user.tokenVersion !== "number") throw new Error("Authenticated session required");
  if (req.body.action !== "disable" && !canEnrollMfa(req.user.role, req.user.features))
    throw new AppError("Authenticator setup is unavailable on your current plan.", 403);
  const result = await changeMfa(req.user.id, req.body.password, req.body.action, req.body.code,
    req.user.sessionId, req.user.tokenVersion, req.body.setupId);
  await AuditService.log({
    action: AuditAction.USER_UPDATED, entityType: "User", entityId: req.user.id,
    actorName: req.user.name, actorType: ActorType.USER, performedByUserId: req.user.id,
    organizationId: req.user.organizationId, ipAddress: req.ip,
    detail: { event: "mfa_" + req.body.action },
  });
  if ("tokenVersion" in result && typeof result.tokenVersion === "number") {
    const token = refreshMfaToken(req.user, result.tokenVersion);
    HttpResponse.ok(res, { enabled: result.enabled, token, backupCodes: result.backupCodes }, "Security settings updated");
  } else {
    HttpResponse.ok(res, result, "Authenticator setup started");
  }
}));
securityRouter.post("/mfa/cancel", authRateLimiter, validate(z.object({ setupId: z.string().regex(/^[a-f0-9]{64}$/) })), asyncHandler(async (req,res) => {
  if (!req.user.sessionId) throw new Error("Authenticated session required");
  await cancelMfaSetup(req.user.id, req.user.sessionId, req.body.setupId);
  HttpResponse.ok(res, { cancelled: true });
}));
securityRouter.get("/sessions", asyncHandler(async (req,res) => {
  const sessions = await prisma.authSession.findMany({ where: { userId: req.user.id, revokedAt: null, challengeHash: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, select: { id: true, userAgent: true, ipAddress: true, lastSeenAt: true, createdAt: true, expiresAt: true } });
  HttpResponse.ok(res, sessions.map(s => ({ ...s, current: s.id === req.user.sessionId })));
}));
securityRouter.delete("/sessions/:id", asyncHandler(async (req,res) => {
  await prisma.authSession.updateMany({ where: { id: String(req.params.id), userId: req.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  HttpResponse.ok(res, { revoked: true });
}));

securityRouter.post("/logout", asyncHandler(async (req,res) => {
  await prisma.authSession.updateMany({ where: { id: req.user.sessionId, userId: req.user.id }, data: { revokedAt: new Date() } });
  HttpResponse.ok(res, { revoked: true });
}));

securityRouter.post("/logout-all", authRateLimiter, validate(z.object({
  password: z.string().min(1).max(72), code: z.string().regex(/^\d{6}$/).optional(),
})), asyncHandler(async (req,res) => {
  await logoutAllSessions(req.user.id, req.body.password, req.body.code);
  HttpResponse.ok(res, { revoked: true });
}));
