"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CalendarFeedCreatedSchema, TagSchema, UserSettingsSchema } from "@job-tracker/types";
import { ApiError } from "@/lib/api-client";
import { parseDeleteAccountForm } from "@/lib/account";
import { formStateFromZodError, type FormState } from "@/lib/form-state";
import { clearAuthCookies, serverApiFetch } from "@/lib/session";
import { parseSettingsForm } from "@/lib/settings-form";
import { parseCreateTagForm, parseUpdateTagForm } from "@/lib/tags";

export async function updateSettings(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseSettingsForm(formData);
  if (!parsed.success) {
    return formStateFromZodError(parsed.error, formData);
  }

  try {
    await serverApiFetch("/settings", UserSettingsSchema, { method: "PATCH", body: JSON.stringify(parsed.data) });
  } catch (error) {
    // Non-API errors include Next's redirect signal — let them through.
    if (!(error instanceof ApiError)) throw error;
    return { error: "Something went wrong. Please try again.", values: Object.fromEntries(formData) as Record<string, string> };
  }

  revalidatePath("/settings");
  // The stale count on the stats page follows the threshold.
  revalidatePath("/applications/stats");
  return { message: "Settings saved" };
}

/** State of the calendar subscription form; the token is only ever seen here, right after creating it. */
export interface CalendarFeedState {
  token?: string;
  createdAt?: string;
  error?: string;
}

/** Creates the subscription link, replacing (and so revoking) any earlier one. */
export async function createCalendarFeed(_state: CalendarFeedState): Promise<CalendarFeedState> {
  try {
    const created = await serverApiFetch("/calendar-feed", CalendarFeedCreatedSchema, { method: "POST" });
    revalidatePath("/settings");
    return created;
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { error: "Couldn't create the link. Please try again." };
  }
}

export async function deleteCalendarFeed(): Promise<void> {
  await serverApiFetch("/calendar-feed", z.undefined(), { method: "DELETE" });
  revalidatePath("/settings");
}

/** Deletes the account after checking the password; the session ends here too. */
export async function deleteAccount(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseDeleteAccountForm(formData);
  if ("state" in parsed) {
    return parsed.state;
  }

  try {
    await serverApiFetch("/account", z.undefined(), { method: "DELETE", body: JSON.stringify(parsed.data) });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 403) {
      return { fieldErrors: { password: ["Wrong password"] } };
    }
    return { error: "Something went wrong. Please try again." };
  }

  await clearAuthCookies();
  redirect("/login?deleted=1");
}

/** Tags show up on the board and in application forms too. */
function revalidateTagPages(): void {
  revalidatePath("/settings");
  revalidatePath("/applications", "layout");
}

function tagErrorState(error: ApiError, formData: FormData): FormState {
  const values = Object.fromEntries(formData) as Record<string, string>;
  if (error.status === 409) {
    return { fieldErrors: { name: ["You already have a tag with this name"] }, values };
  }
  if (error.status === 404) {
    return { error: "This tag no longer exists. Reload the page." };
  }
  return { error: "Something went wrong. Please try again.", values };
}

export async function createTag(_state: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseCreateTagForm(formData);
  if (!parsed.success) {
    return formStateFromZodError(parsed.error, formData);
  }

  try {
    await serverApiFetch("/tags", TagSchema, { method: "POST", body: JSON.stringify(parsed.data) });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return tagErrorState(error, formData);
  }

  revalidateTagPages();
  return {};
}

export async function updateTag(tagId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseUpdateTagForm(formData);
  if (!parsed.success) {
    return formStateFromZodError(parsed.error, formData);
  }

  try {
    await serverApiFetch(`/tags/${encodeURIComponent(tagId)}`, TagSchema, {
      method: "PATCH",
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return tagErrorState(error, formData);
  }

  revalidateTagPages();
  return { message: "Saved" };
}

export async function deleteTag(tagId: string): Promise<void> {
  await serverApiFetch(`/tags/${encodeURIComponent(tagId)}`, z.undefined(), { method: "DELETE" });
  revalidateTagPages();
}
