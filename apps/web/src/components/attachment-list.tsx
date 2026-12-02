import type { Attachment } from "@job-tracker/types";
import { AttachmentUploadForm } from "@/components/attachment-upload-form";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { ATTACHMENT_KIND_LABELS, formatFileSize } from "@/lib/attachment";
import { formatDate } from "@/lib/format";
import type { FormState } from "@/lib/form-state";

/** Server component; the per-attachment actions and links are passed in as factories so this stays testable. */
export function AttachmentList({
  attachments,
  uploadAction,
  deleteAction,
  downloadHref,
}: {
  /** Newest first, as the API returns them. */
  attachments: Attachment[];
  uploadAction: (state: FormState, formData: FormData) => Promise<FormState>;
  deleteAction: (attachmentId: string) => () => Promise<void>;
  downloadHref: (attachmentId: string) => string;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <h2 className="font-medium">Attachments</h2>
      {attachments.length === 0 && <p className="text-sm text-muted-foreground">No attachments yet.</p>}
      {attachments.length > 0 && (
        <ul aria-label="Attachments" className="flex flex-col gap-2">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
            >
              <div className="flex min-w-0 flex-col">
                <a
                  href={downloadHref(attachment.id)}
                  download
                  className="truncate font-medium underline underline-offset-2"
                >
                  {attachment.fileName}
                </a>
                <span className="text-xs text-muted-foreground">
                  {ATTACHMENT_KIND_LABELS[attachment.kind]} · {formatFileSize(attachment.sizeBytes)} · Added{" "}
                  {formatDate(attachment.createdAt)}
                </span>
              </div>
              <ConfirmSubmitButton
                action={deleteAction(attachment.id)}
                confirmMessage={`Remove ${attachment.fileName}?`}
                label="Remove"
                size="sm"
              />
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">Upload a file</summary>
        <div className="pt-3">
          <AttachmentUploadForm action={uploadAction} />
        </div>
      </details>
    </section>
  );
}
