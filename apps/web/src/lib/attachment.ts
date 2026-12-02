import { z } from "zod";
import { ATTACHMENT_MAX_BYTES, AttachmentKindSchema, type AttachmentKind } from "@job-tracker/types";

export const ATTACHMENT_KIND_LABELS: Record<AttachmentKind, string> = {
  CV: "CV",
  COVER_LETTER: "Cover letter",
  OTHER: "Other",
};

/** Link to the download route handler, which proxies the API with the user's cookies. */
export function attachmentDownloadHref(applicationId: string, attachmentId: string): string {
  return `/applications/${encodeURIComponent(applicationId)}/attachments/${encodeURIComponent(attachmentId)}/download`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// The API checks the file's type from its bytes; here we only catch what the user can fix before uploading.
const UploadAttachmentFormSchema = z.object({
  kind: AttachmentKindSchema,
  file: z
    .instanceof(File, { message: "Choose a file" })
    .refine((file) => file.size > 0, { message: "Choose a file" })
    .refine((file) => file.size <= ATTACHMENT_MAX_BYTES, { message: "File is larger than 5 MB" }),
});

export function parseUploadAttachmentForm(formData: FormData) {
  return UploadAttachmentFormSchema.safeParse({ kind: formData.get("kind"), file: formData.get("file") });
}

const ApiErrorBodySchema = z.object({ message: z.string() });

/** A readable message for a failed upload; the API's own 400 messages are written for users. */
export function uploadErrorMessage(status: number, body: string): string {
  if (status === 413) return "File is larger than 5 MB";
  if (status === 400) {
    try {
      const parsed = ApiErrorBodySchema.safeParse(JSON.parse(body));
      if (parsed.success) return parsed.data.message;
    } catch {
      // Not JSON: fall through to the generic message.
    }
  }
  return "Upload failed. Please try again.";
}
