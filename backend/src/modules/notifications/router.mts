// src/modules/notification/router.mts
//
// Unified notifications for org admins and agents (TECHNICIAN role).

import { Router, Request, Response } from "express";
import { prisma } from "@/lib/prisma.mts";
import authenticate, {
  type AuthRequest,
  requireRole,
} from "@/middlewares/authMiddleware.mts";
import HttpResponse from "@/utils/response.mts";
import asyncHandler from "@/lib/asyncHandler.mts";

const router = Router();
router.use(authenticate);
router.use(requireRole("ORG_ADMIN", "EMPLOYEE"));

const NOTIFICATION_SELECT = {
  id: true,
  type: true,
  title: true,
  body: true,
  isRead: true,
  entityType: true,
  entityId: true,
  createdAt: true,
} as const;

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const actor = (req as AuthRequest).user;

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit as string) || 20),
    );
    const unreadOnly = req.query.unreadOnly === "true";
    const skip = (page - 1) * limit;

    const where = {
      recipientId: actor.id,
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: NOTIFICATION_SELECT,
      }),
      prisma.notification.count({ where }),
    ]);

    return HttpResponse.ok(
      res,
      {
        data: notifications,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + limit < total,
        },
      },
      "Notifications fetched successfully",
    );
  }),
);

router.get(
  "/unread-count",
  asyncHandler(async (req: Request, res: Response) => {
    const actor = (req as AuthRequest).user;

    const count = await prisma.notification.count({
      where: { recipientId: actor.id, isRead: false },
    });

    return HttpResponse.ok(res, { count }, "Unread count fetched");
  }),
);

router.post(
  "/read",
  asyncHandler(async (req: Request, res: Response) => {
    const actor = (req as AuthRequest).user;

    const { ids } = req.body as { ids?: string[] };
    if (!Array.isArray(ids) || ids.length === 0) {
      return HttpResponse.badRequest(res, "ids must be a non-empty array");
    }

    const { count } = await prisma.notification.updateMany({
      where: { id: { in: ids }, recipientId: actor.id, isRead: false },
      data: { isRead: true },
    });

    return HttpResponse.ok(
      res,
      { updated: count },
      "Notifications marked as read",
    );
  }),
);

router.post(
  "/read-all",
  asyncHandler(async (req: Request, res: Response) => {
    const actor = (req as AuthRequest).user;

    const { count } = await prisma.notification.updateMany({
      where: { recipientId: actor.id, isRead: false },
      data: { isRead: true },
    });

    return HttpResponse.ok(
      res,
      { updated: count },
      "All notifications marked as read",
    );
  }),
);

export default router;
