"use client";

import { useActionState } from "react";
import { TagColorValues, TAG_NAME_MAX_LENGTH, type Tag } from "@job-tracker/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/form-field";
import { initialFormState, type FormState } from "@/lib/form-state";
import { TAG_COLOR_LABELS } from "@/lib/tags";

const selectClassName = "h-9 rounded-md border border-border bg-transparent px-3 text-sm";

export function TagForm({
  action,
  tag,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  tag?: Tag;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const idPrefix = tag ? `tag-${tag.id}` : "tag-new";
  const errors = (key: string): string[] | undefined => state.fieldErrors?.[key];
  const value = (key: "name" | "color", fallback: string): string => state.values?.[key] ?? fallback;

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      <div className="flex flex-wrap items-end gap-3">
        <FormField id={`${idPrefix}-name`} label="Name" errors={errors("name")}>
          <Input
            id={`${idPrefix}-name`}
            name="name"
            maxLength={TAG_NAME_MAX_LENGTH}
            defaultValue={value("name", tag?.name ?? "")}
            placeholder="e.g. Dream job"
            required
          />
        </FormField>
        <FormField id={`${idPrefix}-color`} label="Color" errors={errors("color")}>
          <select
            id={`${idPrefix}-color`}
            name="color"
            defaultValue={value("color", tag?.color ?? "GRAY")}
            className={selectClassName}
          >
            {TagColorValues.map((color) => (
              <option key={color} value={color}>
                {TAG_COLOR_LABELS[color]}
              </option>
            ))}
          </select>
        </FormField>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving..." : submitLabel}
        </Button>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
    </form>
  );
}
