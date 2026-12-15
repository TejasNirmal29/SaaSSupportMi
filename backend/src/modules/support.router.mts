import { getSupportVideos, getSupportContact } from "./support.youtube.mts";
import { Router } from "express";
import { z } from "zod";
import auth, { requireRole } from "@/middlewares/authMiddleware.mts";
import { authRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import { validate } from "@/lib/validator.mts";
import { prisma } from "@/lib/prisma.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import HttpResponse from "@/utils/response.mts";

const router = Router();
router.use(auth);
const resource = z.object({
  kind: z.enum(["faq","video"]), title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(1).max(10000), published: z.boolean(),
}).refine(v => v.kind !== "video" || /^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[A-Za-z0-9_-]{11}([&?].*)?$/.test(v.content), "Enter a YouTube video URL");
const submission = z.object({ kind: z.enum(["feedback","expert"]), feedbackType: z.enum(["idea","issue","general"]).optional(), subject: z.string().trim().min(3).max(160), details: z.string().trim().min(10).max(5000), rating: z.number().int().min(1).max(5).nullable().optional() });
router.get("/videos", asyncHandler(async (_req,res) => { HttpResponse.ok(res, await getSupportVideos()); }));
router.get("/contact", asyncHandler(async (_req,res) => { HttpResponse.ok(res, getSupportContact()); }));
router.get("/resources", asyncHandler(async (_req,res) => {
  HttpResponse.ok(res, await prisma.supportResource.findMany({ where: { published: true }, orderBy: { createdAt: "asc" } }));
}));
router.post("/submissions", authRateLimiter, validate(submission), asyncHandler(async (req,res) => {
  const { kind, feedbackType, subject, details, rating } = req.body;
  HttpResponse.ok(res, await prisma.supportSubmission.create({ data: { userId: req.user.id, organizationId: req.user.organizationId, kind, feedbackType: kind === "feedback" ? feedbackType || "general" : null, subject, details, rating } }));
}));
router.use("/admin", requireRole("PLATFORM_SUPER_ADMIN"));
router.get("/admin/resources", asyncHandler(async (_req,res) => { HttpResponse.ok(res, await prisma.supportResource.findMany({ orderBy: { createdAt: "desc" } })); }));
router.post("/admin/resources", validate(resource), asyncHandler(async (req,res) => { HttpResponse.ok(res, await prisma.supportResource.create({ data: req.body })); }));
router.put("/admin/resources/:id", validate(resource), asyncHandler(async (req,res) => { HttpResponse.ok(res, await prisma.supportResource.update({ where: { id: String(req.params.id) }, data: req.body })); }));
router.delete("/admin/resources/:id", asyncHandler(async (req,res) => { await prisma.supportResource.delete({ where: { id: String(req.params.id) } }); HttpResponse.ok(res, { deleted: true }); }));
router.get("/admin/submissions", asyncHandler(async (_req,res) => { HttpResponse.ok(res, await prisma.supportSubmission.findMany({ orderBy: { createdAt: "desc" }, take: 200 })); }));
router.patch("/admin/submissions/:id", validate(z.object({ status: z.enum(["open","in_progress","closed"]) })), asyncHandler(async (req,res) => {
  HttpResponse.ok(res, await prisma.supportSubmission.update({ where: { id: String(req.params.id) }, data: { status: req.body.status } }));
}));
export default router;
