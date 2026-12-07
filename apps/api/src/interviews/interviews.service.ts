import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { CreateInterviewInput, Interview, UpcomingInterview, UpdateInterviewInput } from "@job-tracker/types";
import { AppConfigService } from "../config/app-config.service";
import { interviewsToIcs } from "./ics";
import { KIND_LABELS } from "./interview-kind-labels";
import { InterviewsRepository, type InterviewRow, type UpcomingInterviewRow } from "./interviews.repository";

const HOUR_MS = 60 * 60 * 1000;

/** A subscribed calendar drops events that leave the feed, so recent past interviews stay in it. */
export const CALENDAR_FEED_PAST_DAYS = 30;

// Timeline descriptions carry no date/time on purpose: the server would have
// to pick a time zone. The interview list shows the time in the viewer's zone.
@Injectable()
export class InterviewsService {
  constructor(
    private readonly interviewsRepository: InterviewsRepository,
    private readonly config: AppConfigService,
  ) {}

  /** Soonest first. */
  async list(userId: string, applicationId: string): Promise<Interview[]> {
    await this.assertApplicationOwned(userId, applicationId);
    const rows = await this.interviewsRepository.findManyByApplicationId(applicationId);
    return rows.map(toInterview);
  }

  /** Soonest first; interviews already under way (started within the last hour) are still included. */
  async listUpcoming(userId: string, days: number, now: Date = new Date()): Promise<UpcomingInterview[]> {
    const from = new Date(now.getTime() - HOUR_MS);
    const to = new Date(now.getTime() + days * 24 * HOUR_MS);
    const rows = await this.interviewsRepository.findUpcomingForUser(userId, from, to);
    return rows.map(toUpcomingInterview);
  }

  /**
   * Every upcoming interview as an .ics file, with no end to the window
   * (unlike listUpcoming). Same rules otherwise: cancelled interviews and
   * closed or archived applications are left out.
   */
  async calendarForUser(userId: string, now: Date = new Date()): Promise<string> {
    const rows = await this.interviewsRepository.findUpcomingForUser(userId, new Date(now.getTime() - HOUR_MS));
    return interviewsToIcs(rows, this.config.webOrigin, now);
  }

  /**
   * The calendar subscription feed: like calendarForUser, but reaching back
   * CALENDAR_FEED_PAST_DAYS so interviews don't vanish from the user's
   * calendar an hour after they start.
   */
  async calendarFeedForUser(userId: string, now: Date = new Date()): Promise<string> {
    const from = new Date(now.getTime() - CALENDAR_FEED_PAST_DAYS * 24 * HOUR_MS);
    const rows = await this.interviewsRepository.findUpcomingForUser(userId, from);
    return interviewsToIcs(rows, this.config.webOrigin, now, { name: "Job interviews" });
  }

  /** One interview as an .ics file, past or future; 404 if cancelled or not the user's. */
  async calendarForInterview(
    userId: string,
    applicationId: string,
    interviewId: string,
    now: Date = new Date(),
  ): Promise<string> {
    await this.assertApplicationOwned(userId, applicationId);
    const row = await this.interviewsRepository.findWithApplicationById(interviewId, applicationId);
    if (!row) {
      throw new NotFoundException("Interview not found");
    }
    return interviewsToIcs([row], this.config.webOrigin, now);
  }

  async create(userId: string, applicationId: string, input: CreateInterviewInput): Promise<Interview> {
    await this.assertApplicationOwned(userId, applicationId);
    const row = await this.interviewsRepository.create(
      applicationId,
      { kind: input.kind, scheduledAt: new Date(input.scheduledAt), notes: input.notes ?? null },
      { type: "INTERVIEW_SCHEDULED", description: `${KIND_LABELS[input.kind]} scheduled` },
    );
    return toInterview(row);
  }

  async update(
    userId: string,
    applicationId: string,
    interviewId: string,
    input: UpdateInterviewInput,
  ): Promise<Interview> {
    const existing = await this.getOwnedInterview(userId, applicationId, interviewId);

    const data: Prisma.InterviewUpdateInput = {};
    if ("kind" in input) data.kind = input.kind;
    if ("notes" in input) data.notes = input.notes;
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (scheduledAt) data.scheduledAt = scheduledAt;

    // Only a real time change is timeline-worthy; fixing the kind or notes isn't.
    const rescheduled = scheduledAt !== null && scheduledAt.getTime() !== existing.scheduledAt.getTime();
    const kind = input.kind ?? existing.kind;
    const row = await this.interviewsRepository.update(
      interviewId,
      applicationId,
      data,
      rescheduled ? { type: "INTERVIEW_SCHEDULED", description: `${KIND_LABELS[kind]} rescheduled` } : null,
    );
    return toInterview(row);
  }

  async cancel(userId: string, applicationId: string, interviewId: string): Promise<void> {
    const existing = await this.getOwnedInterview(userId, applicationId, interviewId);
    await this.interviewsRepository.cancel(interviewId, applicationId, {
      type: "INTERVIEW_CANCELLED",
      description: `${KIND_LABELS[existing.kind]} cancelled`,
    });
  }

  private async assertApplicationOwned(userId: string, applicationId: string): Promise<void> {
    const application = await this.interviewsRepository.findApplicationForUser(applicationId, userId);
    if (!application) {
      // Same response for "doesn't exist" and "not yours", like ApplicationsService.
      throw new NotFoundException("Application not found");
    }
  }

  private async getOwnedInterview(userId: string, applicationId: string, interviewId: string): Promise<InterviewRow> {
    await this.assertApplicationOwned(userId, applicationId);
    const interview = await this.interviewsRepository.findByIdForApplication(interviewId, applicationId);
    if (!interview) {
      throw new NotFoundException("Interview not found");
    }
    return interview;
  }
}

function toInterview(row: InterviewRow): Interview {
  return {
    id: row.id,
    kind: row.kind,
    scheduledAt: row.scheduledAt.toISOString(),
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toUpcomingInterview(row: UpcomingInterviewRow): UpcomingInterview {
  const { application } = row;
  return {
    ...toInterview(row),
    application: {
      id: application.id,
      position: application.position,
      status: application.status,
      company: { id: application.company.id, name: application.company.name },
    },
  };
}
