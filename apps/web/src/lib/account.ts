import { DeleteAccountInputSchema, type DeleteAccountInput } from "@job-tracker/types";
import type { FormState } from "@/lib/form-state";

/** The delete form: the shared schema plus a checkbox only the form has. */
export function parseDeleteAccountForm(formData: FormData): { data: DeleteAccountInput } | { state: FormState } {
  const parsed = DeleteAccountInputSchema.safeParse({ password: formData.get("password") });
  const confirmed = formData.get("confirm") === "on";
  if (parsed.success && confirmed) {
    return { data: parsed.data };
  }
  return {
    state: {
      fieldErrors: {
        ...(parsed.success ? {} : { password: ["Enter your password"] }),
        ...(confirmed ? {} : { confirm: ["Please confirm"] }),
      },
    },
  };
}
