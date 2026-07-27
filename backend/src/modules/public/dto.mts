import { z } from "zod";
import { orgSlugSchema } from "@/lib/orgSlug.mts";

export const TrackTicketQueryDto = z.object({
  orgSlug: orgSlugSchema,
  ticketNo: z
    .string()
    .min(3)
    .max(40)
    .trim()
    .transform((s) => s.toUpperCase()),
});

export type TrackTicketQueryDtoType = z.infer<typeof TrackTicketQueryDto>;
