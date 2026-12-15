import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import authenticate, { type AuthRequest, requireRole } from "@/middlewares/authMiddleware.mts";
import HttpResponse from "@/utils/response.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import { notificationScope } from "./service.mts";

const router = Router();
router.use(authenticate, requireRole("PLATFORM_SUPER_ADMIN", "ORG_ADMIN", "EMPLOYEE"));
const select = { id: true, type: true, title: true, body: true, isRead: true,
  entityType: true, entityId: true, createdAt: true } as const;
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
  filter: z.enum(["all", "unread", "read"]).optional(),
  unreadOnly: z.string().optional(),
});

router.get("/", asyncHandler(async (req: Request, res: Response) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) return HttpResponse.badRequest(res, "Invalid notification filters");
  const { page, limit, filter, unreadOnly } = parsed.data;
  const status = filter ?? (unreadOnly === "true" ? "unread" : "all");
  const scope = await notificationScope((req as AuthRequest).user);
  const where = { ...scope, ...(status === "all" ? {} : { isRead: status === "read" }) };
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: limit, select }),
    prisma.notification.count({ where }),
  ]);
  return HttpResponse.ok(res, { data, meta: { page, limit, total,
    totalPages: Math.ceil(total / limit), hasMore: skip + data.length < total } }, "Notifications fetched");
}));

router.get("/unread-count", asyncHandler(async (req: Request, res: Response) => {
  const scope = await notificationScope((req as AuthRequest).user);
  const count = await prisma.notification.count({ where: { ...scope, isRead: false } });
  return HttpResponse.ok(res, { count }, "Unread count fetched");
}));

router.post("/read", asyncHandler(async (req: Request, res: Response) => {
  const parsed = z.object({ ids: z.array(z.string().min(1).max(200)).min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) return HttpResponse.badRequest(res, "Provide 1 to 100 notification IDs");
  const scope = await notificationScope((req as AuthRequest).user);
  const { count } = await prisma.notification.updateMany({
    where: { ...scope, id: { in: parsed.data.ids }, isRead: false }, data: { isRead: true },
  });
  return HttpResponse.ok(res, { updated: count }, "Notifications marked as read");
}));

router.post("/read-all", asyncHandler(async (req: Request, res: Response) => {
  const scope = await notificationScope((req as AuthRequest).user);
  const { count } = await prisma.notification.updateMany({
    where: { ...scope, isRead: false }, data: { isRead: true },
  });
  return HttpResponse.ok(res, { updated: count }, "All notifications marked as read");
}));
export default router;
