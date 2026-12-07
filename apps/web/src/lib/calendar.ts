import { apiUrl } from "@/lib/api-client";

/** Links to the .ics route handlers. Kept apart from calendar-download.ts, which is server-only. */
export const ALL_INTERVIEWS_CALENDAR_HREF = "/applications/calendar";

export function interviewCalendarHref(applicationId: string, interviewId: string): string {
  return `/applications/${encodeURIComponent(applicationId)}/interviews/${encodeURIComponent(interviewId)}/calendar`;
}

/**
 * The subscription URL for a calendar feed token. It points straight at the
 * API: calendar apps send no cookies, so there's nothing for the web app to
 * proxy. `webcal` is the same URL with the scheme most calendar apps open.
 */
export function calendarFeedUrls(token: string): { https: string; webcal: string } {
  const https = apiUrl(`/calendar-feed/${encodeURIComponent(token)}.ics`);
  return { https, webcal: https.replace(/^https?:/, "webcal:") };
}
