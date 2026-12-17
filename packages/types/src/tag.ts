import { z } from "zod";

/** Mirrors prisma/schema.prisma's `TagColor` enum by hand. */
export const TagColorValues = ["GRAY", "RED", "ORANGE", "YELLOW", "GREEN", "BLUE", "PURPLE", "PINK"] as const;
export const TagColorSchema = z.enum(TagColorValues);
export type TagColor = z.infer<typeof TagColorSchema>;

export const TAG_NAME_MAX_LENGTH = 30;
/** Per user, counting non-deleted tags. */
export const MAX_TAGS_PER_USER = 50;
export const MAX_TAGS_PER_APPLICATION = 10;

/** A tag as embedded in an application. */
export const TagSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: TagColorSchema,
});
export type Tag = z.infer<typeof TagSchema>;

/** Response item of GET /tags, sorted by name. The count leaves out archived applications. */
export const TagWithCountSchema = TagSchema.extend({
  applicationCount: z.number().int().nonnegative(),
});
export type TagWithCount = z.infer<typeof TagWithCountSchema>;

const TagNameSchema = z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH);

export const CreateTagInputSchema = z.object({
  name: TagNameSchema,
  color: TagColorSchema.optional(),
});
export type CreateTagInput = z.infer<typeof CreateTagInputSchema>;

export const UpdateTagInputSchema = z
  .object({
    name: TagNameSchema.optional(),
    color: TagColorSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "Provide at least one field to update" });
export type UpdateTagInput = z.infer<typeof UpdateTagInputSchema>;

/** Tag ids for an application; duplicates are dropped, ownership is checked by the API. */
export const TagIdsSchema = z
  .array(z.string().min(1).max(100))
  .max(MAX_TAGS_PER_APPLICATION)
  .transform((ids) => [...new Set(ids)]);
