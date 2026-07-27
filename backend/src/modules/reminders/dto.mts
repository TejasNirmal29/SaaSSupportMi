// src/modules/reminder/dto.mts

import { z } from "zod";

export const ReminderListQueryDto = z.object({
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
});

export type ReminderListQueryDtoType = z.infer<typeof ReminderListQueryDto>;
