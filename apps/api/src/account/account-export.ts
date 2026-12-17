import type { AccountExport } from "@job-tracker/types";
import type { AccountExportRow } from "./account.repository";

const iso = (date: Date): string => date.toISOString();
const isoOrNull = (date: Date | null): string | null => (date ? date.toISOString() : null);

/** Maps the stored rows to the export file's shape; see AccountExportSchema. */
export function toAccountExport(row: AccountExportRow, now: Date): AccountExport {
  return {
    format: "job-tracker-export",
    version: 1,
    exportedAt: iso(now),
    user: {
      email: row.email,
      name: row.name,
      createdAt: iso(row.createdAt),
      settings: {
        timeZone: row.timeZone,
        staleDigestEnabled: row.staleDigestEnabled,
        staleDays: row.staleDays,
        interviewRemindersEnabled: row.interviewRemindersEnabled,
        followUpRemindersEnabled: row.followUpRemindersEnabled,
      },
    },
    tags: row.tags,
    applications: row.applications.map((app) => {
      const contactIds = new Set(app.contacts.map((contact) => contact.id));
      return {
        id: app.id,
        position: app.position,
        status: app.status,
        company: app.company,
        source: app.source,
        url: app.url,
        appliedAt: isoOrNull(app.appliedAt),
        notes: app.notes,
        techStack: app.techStack,
        tags: app.tags.map((tag) => tag.name),
        location: app.location,
        workMode: app.workMode,
        salaryMin: app.salaryMin?.toFixed(2) ?? null,
        salaryMax: app.salaryMax?.toFixed(2) ?? null,
        salaryCurrency: app.salaryCurrency,
        salaryPeriod: app.salaryPeriod,
        createdAt: iso(app.createdAt),
        updatedAt: iso(app.updatedAt),
        archivedAt: isoOrNull(app.deletedAt),
        history: app.activities.map((activity) => ({ ...activity, createdAt: iso(activity.createdAt) })),
        interviews: app.interviews.map((interview) => ({
          ...interview,
          scheduledAt: iso(interview.scheduledAt),
          createdAt: iso(interview.createdAt),
        })),
        contacts: app.contacts.map((contact) => ({ ...contact, createdAt: iso(contact.createdAt) })),
        followUps: app.followUps.map((followUp) => ({
          // Stored as a DATE, read back as UTC midnight.
          dueDate: iso(followUp.dueDate).slice(0, 10),
          note: followUp.note,
          // A removed contact isn't exported, so don't point at it.
          contactId: followUp.contactId && contactIds.has(followUp.contactId) ? followUp.contactId : null,
          doneAt: isoOrNull(followUp.doneAt),
          createdAt: iso(followUp.createdAt),
        })),
        attachments: app.attachments.map((attachment) => ({ ...attachment, createdAt: iso(attachment.createdAt) })),
      };
    }),
  };
}
