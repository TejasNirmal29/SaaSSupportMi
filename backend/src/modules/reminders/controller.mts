// src/modules/reminder/controller.mts

import type { Request, Response } from "express";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import HttpResponse from "@/utils/response.mts";
import reminderService from "./service.mts";
import type { ReminderListQueryDtoType } from "./dto.mts";

function getParsedQuery<T>(req: Request): T {
  return ((req as any).parsedQuery ?? req.query) as unknown as T;
}

class ReminderController {
  /** GET /api/reminders */
  getReminders = async (req: Request, res: Response): Promise<void> => {
    const result = await reminderService.getReminders(
      getParsedQuery<ReminderListQueryDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "Reminders fetched successfully");
  };

  /** GET /api/reminders/count */
  getCount = async (req: Request, res: Response): Promise<void> => {
    const result = await reminderService.getCount((req as AuthRequest).user);
    HttpResponse.ok(res, result, "Reminder count fetched");
  };
}

export default new ReminderController();
