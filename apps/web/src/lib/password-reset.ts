import { ResetPasswordInputSchema, type ResetPasswordInput } from "@job-tracker/types";
import { formStateFromZodError, type FormState } from "@/lib/form-state";

export const RESET_LINK_INVALID = "This reset link is invalid or has expired. Request a new one.";
export const RESET_EMAIL_SENT = "If an account exists for this e-mail, we've sent a link to reset the password.";

/**
 * The reset form: the shared schema plus a confirmation field, which only the
 * form has. The token comes from a hidden field filled from the link.
 */
export function parseResetPasswordForm(formData: FormData): { data: ResetPasswordInput } | { state: FormState } {
  const parsed = ResetPasswordInputSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const state = formStateFromZodError(parsed.error);
    // A broken token isn't something the user can fix in the form.
    if (state.fieldErrors?.token) {
      return { state: { error: RESET_LINK_INVALID } };
    }
    return { state };
  }
  if (formData.get("confirmPassword") !== parsed.data.password) {
    return { state: { fieldErrors: { confirmPassword: ["Passwords don't match"] } } };
  }
  return { data: parsed.data };
}
