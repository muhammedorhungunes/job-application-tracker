"use client";

import { useActionState } from "react";
import { ATTACHMENT_ACCEPT, AttachmentKindValues } from "@job-tracker/types";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/form-field";
import { ATTACHMENT_KIND_LABELS } from "@/lib/attachment";
import { initialFormState, type FormState } from "@/lib/form-state";

export function AttachmentUploadForm({
  action,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const errors = (key: string): string[] | undefined => state.fieldErrors?.[key];

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <FormField id="attachment-file" label="File" errors={errors("file")}>
          <input
            id="attachment-file"
            name="file"
            type="file"
            accept={ATTACHMENT_ACCEPT}
            required
            className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-transparent file:px-3 file:py-1.5 file:text-sm"
          />
        </FormField>
        <FormField id="attachment-kind" label="Type" errors={errors("kind")}>
          <select
            id="attachment-kind"
            name="kind"
            defaultValue={state.values?.kind ?? "CV"}
            className="h-9 rounded-md border border-border bg-transparent px-3 text-sm"
          >
            {AttachmentKindValues.map((kind) => (
              <option key={kind} value={kind}>
                {ATTACHMENT_KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <p className="text-xs text-muted-foreground">PDF, DOCX, TXT, PNG or JPEG, up to 5 MB.</p>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Uploading..." : "Upload"}
        </Button>
      </div>
    </form>
  );
}
