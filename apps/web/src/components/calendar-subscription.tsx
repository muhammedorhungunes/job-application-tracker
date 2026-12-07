"use client";

import { useActionState, useState } from "react";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { LocalDateTime } from "@/components/local-date-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CalendarFeedState } from "@/app/settings/actions";
import { calendarFeedUrls } from "@/lib/calendar";

/**
 * Create, replace or turn off the interview calendar subscription. The server
 * keeps only a hash of the token, so the link is shown once, right after it
 * is created.
 */
export function CalendarSubscription({
  createdAt,
  createAction,
  deleteAction,
}: {
  /** From the settings; null when there is no link. */
  createdAt: string | null;
  createAction: (state: CalendarFeedState) => Promise<CalendarFeedState>;
  deleteAction: () => Promise<void>;
}) {
  const [state, formAction, pending] = useActionState(createAction, {});
  // The URL that was copied, so a newer link's button starts as "Copy" again.
  const [copiedUrl, setCopiedUrl] = useState<string>();

  // The action's state outlives the link: once it is replaced (another tab) or
  // turned off, the stored date no longer matches and the stale URL is hidden.
  const freshToken = state.token && state.createdAt === createdAt ? state.token : undefined;
  const urls = freshToken ? calendarFeedUrls(freshToken) : undefined;

  async function copy(url: string): Promise<void> {
    await navigator.clipboard.writeText(url);
    setCopiedUrl(url);
  }

  return (
    <section className="flex w-full max-w-xl flex-col gap-4">
      <h2 className="font-medium">Calendar subscription</h2>
      <p className="-mt-2 text-sm text-muted-foreground">
        Subscribe to your interviews in Google Calendar, Apple Calendar or Outlook. New, moved and cancelled interviews
        update on their own; interviews from the last 30 days stay in the calendar.
      </p>

      {urls && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
          <label htmlFor="calendarFeedUrl" className="text-sm font-medium">
            Your subscription link
          </label>
          <div className="flex gap-2">
            <Input id="calendarFeedUrl" readOnly value={urls.https} onFocus={(event) => event.target.select()} />
            <Button type="button" variant="outline" onClick={() => void copy(urls.https)}>
              {copiedUrl === urls.https ? "Copied" : "Copy"}
            </Button>
          </div>
          <a href={urls.webcal} className="text-sm hover:underline">
            Open in calendar app
          </a>
          <p className="text-xs text-muted-foreground">
            This link is only shown once. Anyone with it can see your interviews, so keep it private.
          </p>
        </div>
      )}

      {createdAt && !urls && (
        <p className="text-sm text-muted-foreground">
          Link created <LocalDateTime iso={createdAt} />. Lost it? Create a new one.
        </p>
      )}

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex flex-wrap gap-2">
        <form
          action={formAction}
          onSubmit={(event) => {
            if (createdAt && !window.confirm("Create a new link? The old link will stop working.")) {
              event.preventDefault();
            }
          }}
        >
          <Button type="submit" variant={createdAt ? "outline" : "default"} disabled={pending}>
            {pending ? "Creating..." : createdAt ? "Create new link" : "Create subscription link"}
          </Button>
        </form>
        {createdAt && (
          <ConfirmSubmitButton
            action={deleteAction}
            confirmMessage="Turn off the calendar subscription? Calendars using the link will stop updating."
            label="Turn off"
          />
        )}
      </div>
    </section>
  );
}
