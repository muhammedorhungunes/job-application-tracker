"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/form-field";
import { initialFormState, type FormState } from "@/lib/form-state";

export function DeleteAccountForm({
  action,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);

  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-lg border border-red-200 p-4">
      <p className="text-sm text-muted-foreground">
        Your applications, notes, interviews, contacts, follow-ups and files are removed from the app and you are
        logged out everywhere. Download your data first if you want to keep it.
      </p>
      <FormField id="deletePassword" label="Your password" errors={state.fieldErrors?.password}>
        <Input id="deletePassword" name="password" type="password" autoComplete="current-password" required />
      </FormField>
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirm" required />
          I understand that this can&apos;t be undone
        </label>
        {state.fieldErrors?.confirm?.[0] && <p className="text-sm text-red-600">{state.fieldErrors.confirm[0]}</p>}
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <Button type="submit" variant="outline" disabled={pending} className="self-start border-red-300 text-red-700">
        {pending ? "Deleting..." : "Delete account"}
      </Button>
    </form>
  );
}
