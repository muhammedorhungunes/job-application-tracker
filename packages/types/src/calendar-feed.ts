import { z } from "zod";

/** 32 random bytes as base64url, as created by POST /calendar-feed. */
export const CalendarFeedTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, { message: "Invalid calendar feed token" });

/**
 * Response of POST /calendar-feed. The token is only ever returned here: the
 * server keeps just its hash, so a lost link is replaced, not shown again.
 */
export const CalendarFeedCreatedSchema = z.object({
  token: CalendarFeedTokenSchema,
  createdAt: z.string().datetime(),
});
export type CalendarFeedCreated = z.infer<typeof CalendarFeedCreatedSchema>;
