// src/modules/reminder/service.mts

import { AppError } from "@/middlewares/error.middleware.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import reminderRepository from "./repository.mts";
import { REMINDER_THRESHOLD } from "./interface.mts";
import type { PaginatedReminders } from "./interface.mts";
import type { ReminderListQueryDtoType } from "./dto.mts";

class ReminderService {
  /**
   * Returns open-ticket reminders scoped by role:
   *  - SUPER_ADMIN → all tickets not closed for 24 h
   *  - TECHNICIAN  → only their assigned tickets not closed for 4 h
   */
  async getReminders(
    query: ReminderListQueryDtoType,
    actor: JWTPayload,
  ): Promise<PaginatedReminders> {
    const organizationId = requireOrganizationId(actor.organizationId);

    if (actor.role === "ORG_ADMIN") {
      return reminderRepository.findOpenTickets({
        page: query.page,
        limit: query.limit,
        search: query.search,
        organizationId,
        thresholdMs: REMINDER_THRESHOLD.SUPER_ADMIN,
      });
    }

    if (actor.role === "EMPLOYEE") {
      return reminderRepository.findOpenTickets({
        page: query.page,
        limit: query.limit,
        search: query.search,
        organizationId,
        technicianId: actor.id, // scoped to themselves
        thresholdMs: REMINDER_THRESHOLD.TECHNICIAN,
      });
    }

    throw new AppError("Forbidden", 403);
  }

  /**
   * Badge count — same scoping rules as getReminders.
   */
  async getCount(actor: JWTPayload): Promise<{ count: number }> {
    const organizationId = requireOrganizationId(actor.organizationId);

    if (actor.role === "ORG_ADMIN") {
      const count = await reminderRepository.countOpenTickets({
        organizationId,
        thresholdMs: REMINDER_THRESHOLD.SUPER_ADMIN,
      });
      return { count };
    }
    if (actor.role === "EMPLOYEE") {
      const count = await reminderRepository.countOpenTickets({
        organizationId,
        technicianId: actor.id,
        thresholdMs: REMINDER_THRESHOLD.TECHNICIAN,
      });
      return { count };
    }
    throw new AppError("Forbidden", 403);
  }
}

export default new ReminderService();
