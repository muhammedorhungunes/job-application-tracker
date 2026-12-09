"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ForgotPasswordInputSchema, LoginInputSchema, RegisterInputSchema } from "@job-tracker/types";
import { ApiError, apiFetch, apiFetchWithCookies } from "@/lib/api-client";
import { buildAuthCookieHeader } from "@/lib/auth-cookies";
import type { FormState } from "@/lib/form-state";
import { parseResetPasswordForm, RESET_EMAIL_SENT, RESET_LINK_INVALID } from "@/lib/password-reset";
import { clearAuthCookies, storeAuthCookies } from "@/lib/session";

const GENERIC_ERROR = "Something went wrong. Please try again.";

export async function login(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = LoginInputSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    const { setCookies } = await apiFetchWithCookies<unknown>("/auth/login", {
      method: "POST",
      body: JSON.stringify(parsed.data),
    });
    await storeAuthCookies(setCookies);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: "Invalid email or password" };
    }
    return { error: GENERIC_ERROR };
  }

  redirect("/applications");
}

export async function register(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = RegisterInputSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    const { setCookies } = await apiFetchWithCookies<unknown>("/auth/register", {
      method: "POST",
      body: JSON.stringify(parsed.data),
    });
    await storeAuthCookies(setCookies);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      return { error: "Email already registered" };
    }
    return { error: GENERIC_ERROR };
  }

  redirect("/applications");
}

export async function forgotPassword(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = ForgotPasswordInputSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    await apiFetch("/auth/forgot-password", { method: "POST", body: JSON.stringify(parsed.data) });
  } catch {
    return { error: GENERIC_ERROR };
  }
  // The same answer whether or not the e-mail has an account.
  return { message: RESET_EMAIL_SENT };
}

export async function resetPassword(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseResetPasswordForm(formData);
  if ("state" in parsed) {
    return parsed.state;
  }

  try {
    await apiFetch("/auth/reset-password", { method: "POST", body: JSON.stringify(parsed.data) });
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) {
      return { error: RESET_LINK_INVALID };
    }
    return { error: GENERIC_ERROR };
  }

  // Every session was logged out by the reset, so this device logs in again too.
  await clearAuthCookies();
  redirect("/login?reset=1");
}

export async function logout(): Promise<void> {
  // Not serverApiFetch: its 401 -> /login redirect would skip clearing the
  // local cookies below. The local session is cleared whatever the API says.
  const store = await cookies();
  const cookieHeader = buildAuthCookieHeader((name) => store.get(name)?.value);
  if (cookieHeader) {
    await apiFetch("/auth/logout", { method: "POST", headers: { Cookie: cookieHeader } }).catch(() => undefined);
  }
  await clearAuthCookies();
  redirect("/login");
}
