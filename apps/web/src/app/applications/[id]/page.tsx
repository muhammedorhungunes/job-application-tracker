import { notFound } from "next/navigation";
import type { z } from "zod";
import {
  ActivitySchema,
  ApplicationSchema,
  AttachmentSchema,
  ContactSchema,
  DueFollowUpSchema,
  FollowUpSchema,
  InterviewSchema,
  TagWithCountSchema,
  type Activity,
  type Application,
  type Attachment,
  type Contact,
  type FollowUp,
  type Interview,
} from "@job-tracker/types";
import { ActivityTimeline } from "@/components/activity-timeline";
import { AttachmentList } from "@/components/attachment-list";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { ContactList } from "@/components/contact-list";
import { FollowUpList } from "@/components/follow-up-list";
import { InterviewList } from "@/components/interview-list";
import { ApplicationForm } from "@/components/application-form";
import { TagChips } from "@/components/tag-chip";
import { ApiError } from "@/lib/api-client";
import { attachmentDownloadHref } from "@/lib/attachment";
import { interviewCalendarHref } from "@/lib/calendar";
import { formatDate, formatLocation, formatSalary } from "@/lib/format";
import { serverApiFetch } from "@/lib/session";
import {
  addNote,
  cancelInterview,
  archiveApplication,
  completeFollowUp,
  createContact,
  createFollowUp,
  createInterview,
  deleteAttachment,
  deleteContact,
  deleteFollowUp,
  deleteNote,
  updateApplication,
  updateContact,
  updateFollowUp,
  updateInterview,
  uploadAttachment,
} from "../actions";

async function getApplication(id: string): Promise<Application> {
  try {
    return await serverApiFetch(`/applications/${encodeURIComponent(id)}`, ApplicationSchema);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

// Sub-resources are fetched in parallel with the application: a missing
// application is reported by getApplication's notFound(), so a 404 on these
// just yields an empty list.
async function getSubresource<T>(path: string, schema: z.ZodType<T[]>): Promise<T[]> {
  try {
    return await serverApiFetch(path, schema);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/applications/${encodeURIComponent(id)}`;
  const [application, activities, interviews, contacts, followUps, attachments, dueFollowUps, tags] = await Promise.all([
    getApplication(id),
    getSubresource<Activity>(`${base}/activities`, ActivitySchema.array()),
    getSubresource<Interview>(`${base}/interviews`, InterviewSchema.array()),
    getSubresource<Contact>(`${base}/contacts`, ContactSchema.array()),
    getSubresource<FollowUp>(`${base}/follow-ups`, FollowUpSchema.array()),
    getSubresource<Attachment>(`${base}/attachments`, AttachmentSchema.array()),
    // "Due" depends on the user's time zone, which the API knows; reusing its due list keeps one rule.
    serverApiFetch("/follow-ups/due", DueFollowUpSchema.array()),
    serverApiFetch("/tags", TagWithCountSchema.array()),
  ]);
  // "Berlin · Hybrid · €60,000–€75,000 / year", skipping whatever isn't set.
  const details = [formatLocation(application), formatSalary(application)].filter((part): part is string => Boolean(part));

  return (
    // The layout is wide for the Kanban board; forms read better narrower.
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{application.position}</h1>
          <p className="text-muted-foreground">{application.company.name}</p>
          {details.length > 0 && <p className="text-sm">{details.join(" · ")}</p>}
          <TagChips tags={application.tags} className="my-1" />
          <p className="text-sm text-muted-foreground">Last updated {formatDate(application.updatedAt)}</p>
        </div>
        <ConfirmSubmitButton
          action={archiveApplication.bind(null, id)}
          confirmMessage="Archive this application? You can restore it from Archived."
          label="Archive"
        />
      </div>
      <ApplicationForm
        action={updateApplication.bind(null, id)}
        application={application}
        submitLabel="Save changes"
        tags={tags}
      />
      <InterviewList
        interviews={interviews}
        now={new Date()}
        createAction={createInterview.bind(null, id)}
        updateAction={(interviewId) => updateInterview.bind(null, id, interviewId)}
        cancelAction={(interviewId) => cancelInterview.bind(null, id, interviewId)}
        calendarHref={(interviewId) => interviewCalendarHref(id, interviewId)}
      />
      <FollowUpList
        followUps={followUps}
        dueIds={new Set(dueFollowUps.map((followUp) => followUp.id))}
        contacts={contacts}
        createAction={createFollowUp.bind(null, id)}
        updateAction={(followUpId) => updateFollowUp.bind(null, id, followUpId)}
        doneAction={(followUpId) => completeFollowUp.bind(null, id, followUpId)}
        deleteAction={(followUpId) => deleteFollowUp.bind(null, id, followUpId)}
      />
      <ContactList
        contacts={contacts}
        createAction={createContact.bind(null, id)}
        updateAction={(contactId) => updateContact.bind(null, id, contactId)}
        deleteAction={(contactId) => deleteContact.bind(null, id, contactId)}
      />
      <AttachmentList
        attachments={attachments}
        uploadAction={uploadAttachment.bind(null, id)}
        deleteAction={(attachmentId) => deleteAttachment.bind(null, id, attachmentId)}
        downloadHref={(attachmentId) => attachmentDownloadHref(id, attachmentId)}
      />
      <ActivityTimeline
        activities={activities}
        addNoteAction={addNote.bind(null, id)}
        deleteNoteAction={(noteId) => deleteNote.bind(null, id, noteId)}
      />
    </div>
  );
}
