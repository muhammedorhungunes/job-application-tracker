import { TagWithCountSchema, UserSettingsSchema } from "@job-tracker/types";
import { CalendarSubscription } from "@/components/calendar-subscription";
import { DeleteAccountForm } from "@/components/delete-account-form";
import { SettingsForm } from "@/components/settings-form";
import { TagManager } from "@/components/tag-manager";
import { serverApiFetch } from "@/lib/session";
import { timeZoneOptions } from "@/lib/settings-form";
import {
  createCalendarFeed,
  createTag,
  deleteAccount,
  deleteCalendarFeed,
  deleteTag,
  updateSettings,
  updateTag,
} from "./actions";

export default async function SettingsPage() {
  const [settings, tags] = await Promise.all([
    serverApiFetch("/settings", UserSettingsSchema),
    serverApiFetch("/tags", TagWithCountSchema.array()),
  ]);
  // Built on the server: the API validates zones with the same Node Intl data.
  const zones = timeZoneOptions(settings.timeZone, Intl.supportedValuesOf("timeZone"));

  return (
    <>
      <h1 className="text-2xl font-semibold">Settings</h1>
      <SettingsForm action={updateSettings} settings={settings} timeZones={zones} />
      <TagManager
        tags={tags}
        createAction={createTag}
        updateAction={(tagId) => updateTag.bind(null, tagId)}
        deleteAction={(tagId) => deleteTag.bind(null, tagId)}
      />
      <CalendarSubscription
        createdAt={settings.calendarFeedCreatedAt}
        createAction={createCalendarFeed}
        deleteAction={deleteCalendarFeed}
      />
      <section className="flex w-full max-w-xl flex-col gap-4">
        <h2 className="font-medium">Your data</h2>
        <p className="-mt-2 text-sm text-muted-foreground">
          Download everything you stored as a JSON file: applications (archived ones too), history, interviews,
          contacts, follow-ups and tags. Attached files are listed by name; download them from each application.
        </p>
        {/* A plain link: the route handler answers with a file download. */}
        <a href="/settings/export" className="self-start text-sm underline">
          Download my data (.json)
        </a>
      </section>
      <section className="flex w-full max-w-xl flex-col gap-4">
        <h2 className="font-medium">Delete account</h2>
        <DeleteAccountForm action={deleteAccount} />
      </section>
    </>
  );
}
