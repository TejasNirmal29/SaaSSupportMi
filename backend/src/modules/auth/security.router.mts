import { Router } from "express";
import { z } from "zod";
import auth from "@/middlewares/authMiddleware.mts";
import { authRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";
import { validate } from "@/lib/validator.mts";
import { prisma } from "@/lib/prisma.mts";
import { changeMfa, securityStatus, verifyLoginChallenge, logoutAllSessions } from "./security.mts";

export const securityRouter = Router();
securityRouter.post("/verify", authRateLimiter, validate(z.object({ challenge: z.string().max(4000), code: z.string().regex(/^\d{6}$/) })), asyncHandler(async (req,res) => {
  HttpResponse.ok(res, await verifyLoginChallenge(req.body.challenge, req.body.code), "Login successful");
}));
securityRouter.use(auth);
securityRouter.get("/", asyncHandler(async (req,res) => { HttpResponse.ok(res, await securityStatus(req.user.id)); }));
securityRouter.post("/mfa", authRateLimiter, validate(z.object({
  action: z.enum(["setup","enable","disable"]), password: z.string().min(1).max(72), code: z.string().regex(/^\d{6}$/).optional(),
})), asyncHandler(async (req,res) => {
  const result = await changeMfa(req.user.id, req.body.password, req.body.action, req.body.code);
  if (req.body.action !== "setup") await prisma.authSession.updateMany({ where: { userId: req.user.id, id: { not: req.user.sessionId! }, revokedAt: null }, data: { revokedAt: new Date() } });
  HttpResponse.ok(res, result, "Security settings updated");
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
