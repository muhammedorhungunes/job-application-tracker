import { z } from "zod";
import { ActivityTypeSchema } from "./activity";
import { ApplicationStatusSchema, SalaryPeriodSchema, WorkModeSchema } from "./application";
import { AttachmentKindSchema } from "./attachment";
import { InterviewKindSchema } from "./interview";
import { TagColorSchema } from "./tag";

/** Account deletion asks for the password again, so an open session alone can't delete. */
export const DeleteAccountInputSchema = z.object({
  password: z.string().min(1),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountInputSchema>;

const isoDateTime = z.string().datetime();

/**
 * GET /account/export. Dates are ISO UTC, follow-up days YYYY-MM-DD, money
 * amounts decimal strings. Attachments are listed without their files.
 */
export const AccountExportSchema = z.object({
  format: z.literal("job-tracker-export"),
  version: z.literal(1),
  exportedAt: isoDateTime,
  user: z.object({
    email: z.string(),
    name: z.string(),
    createdAt: isoDateTime,
    settings: z.object({
      timeZone: z.string().nullable(),
      staleDigestEnabled: z.boolean(),
      staleDays: z.number().int().nullable(),
      interviewRemindersEnabled: z.boolean(),
      followUpRemindersEnabled: z.boolean(),
    }),
  }),
  /** The user's tags, sorted by name; deleted ones are left out. */
  tags: z.array(z.object({ name: z.string(), color: TagColorSchema })),
  applications: z.array(
    z.object({
      id: z.string(),
      position: z.string(),
      status: ApplicationStatusSchema,
      company: z.object({ name: z.string(), website: z.string().nullable() }),
      source: z.string().nullable(),
      url: z.string().nullable(),
      appliedAt: isoDateTime.nullable(),
      notes: z.string().nullable(),
      techStack: z.array(z.string()),
      /** Names of the tags above, sorted. */
      tags: z.array(z.string()),
      location: z.string().nullable(),
      workMode: WorkModeSchema.nullable(),
      salaryMin: z.string().nullable(),
      salaryMax: z.string().nullable(),
      salaryCurrency: z.string().nullable(),
      salaryPeriod: SalaryPeriodSchema.nullable(),
      createdAt: isoDateTime,
      updatedAt: isoDateTime,
      /** Set when the application is archived; archived applications are still exported. */
      archivedAt: isoDateTime.nullable(),
      history: z.array(
        z.object({
          type: ActivityTypeSchema,
          description: z.string(),
          fromStatus: ApplicationStatusSchema.nullable(),
          toStatus: ApplicationStatusSchema.nullable(),
          createdAt: isoDateTime,
        }),
      ),
      interviews: z.array(
        z.object({ kind: InterviewKindSchema, scheduledAt: isoDateTime, notes: z.string().nullable(), createdAt: isoDateTime }),
      ),
      contacts: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          role: z.string().nullable(),
          email: z.string().nullable(),
          phone: z.string().nullable(),
          linkedinUrl: z.string().nullable(),
          notes: z.string().nullable(),
          createdAt: isoDateTime,
        }),
      ),
      followUps: z.array(
        z.object({
          dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          note: z.string(),
          /** One of this application's contacts above, if the follow-up names one. */
          contactId: z.string().nullable(),
          doneAt: isoDateTime.nullable(),
          createdAt: isoDateTime,
        }),
      ),
      attachments: z.array(
        z.object({
          kind: AttachmentKindSchema,
          fileName: z.string(),
          contentType: z.string(),
          sizeBytes: z.number().int(),
          createdAt: isoDateTime,
        }),
      ),
    }),
  ),
});
export type AccountExport = z.infer<typeof AccountExportSchema>;
