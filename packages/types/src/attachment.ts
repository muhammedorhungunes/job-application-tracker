import { z } from "zod";

/** Mirrors prisma/schema.prisma's `AttachmentKind` enum by hand, same as InterviewKindValues. */
export const AttachmentKindValues = ["CV", "COVER_LETTER", "OTHER"] as const;
export const AttachmentKindSchema = z.enum(AttachmentKindValues);
export type AttachmentKind = z.infer<typeof AttachmentKindSchema>;

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MAX_PER_APPLICATION = 20;

/**
 * Hint for `<input type="file" accept>` only: the API detects the real type
 * from the file's bytes (PDF, DOCX, TXT, PNG, JPEG) and rejects the rest.
 */
export const ATTACHMENT_ACCEPT = ".pdf,.docx,.txt,.png,.jpg,.jpeg";

/** An attachment's metadata as returned by the API; the file itself is a separate download. */
export const AttachmentSchema = z.object({
  id: z.string(),
  kind: AttachmentKindSchema,
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

/** The non-file fields of the multipart upload. */
export const CreateAttachmentInputSchema = z.object({
  kind: AttachmentKindSchema,
});
export type CreateAttachmentInput = z.infer<typeof CreateAttachmentInputSchema>;
