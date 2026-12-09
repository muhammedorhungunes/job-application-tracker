import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { UnrecoverableError, type Job } from "bullmq";
import type { z } from "zod";
import { EmailSendError } from "./email/email-sender";
import { FollowUpRemindersService } from "./follow-up-reminders.service";
import { InterviewRemindersService } from "./interview-reminders.service";
import {
  INTERVIEW_SCAN_JOB,
  REMINDERS_QUEUE,
  SCAN_JOB,
  SEND_DIGEST_JOB,
  SEND_FOLLOW_UP_DIGEST_JOB,
  SEND_INTERVIEW_REMINDER_JOB,
  SEND_PASSWORD_RESET_JOB,
  SendDigestJobDataSchema,
  SendFollowUpDigestJobDataSchema,
  SendInterviewReminderJobDataSchema,
  SendPasswordResetJobDataSchema,
} from "./notifications.constants";
import { PasswordResetEmailService } from "./password-reset-email.service";
import { RemindersService } from "./reminders.service";

@Processor(REMINDERS_QUEUE)
export class RemindersProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindersProcessor.name);

  constructor(
    private readonly remindersService: RemindersService,
    private readonly interviewRemindersService: InterviewRemindersService,
    private readonly followUpRemindersService: FollowUpRemindersService,
    private readonly passwordResetEmailService: PasswordResetEmailService,
  ) {
    super();
  }

  async process(job: Job<unknown>): Promise<void> {
    switch (job.name) {
      case SCAN_JOB: {
        // Both e-mails go out at REMINDER_HOUR local, so they share the hourly scan.
        const now = new Date();
        await this.remindersService.enqueueDigests(now);
        await this.followUpRemindersService.enqueueDue(now);
        return;
      }
      case SEND_DIGEST_JOB:
        await this.runSend(job, SendDigestJobDataSchema, (data) => this.remindersService.sendDigest(data, new Date()));
        return;
      case SEND_FOLLOW_UP_DIGEST_JOB:
        await this.runSend(job, SendFollowUpDigestJobDataSchema, (data) =>
          this.followUpRemindersService.send(data, new Date()),
        );
        return;
      case INTERVIEW_SCAN_JOB:
        await this.interviewRemindersService.enqueueDue(new Date());
        return;
      case SEND_INTERVIEW_REMINDER_JOB:
        await this.runSend(job, SendInterviewReminderJobDataSchema, (data) =>
          this.interviewRemindersService.send(data, new Date()),
        );
        return;
      case SEND_PASSWORD_RESET_JOB:
        await this.runSend(job, SendPasswordResetJobDataSchema, (data) =>
          this.passwordResetEmailService.send(data, new Date()),
        );
        return;
      default:
        this.logger.warn(`Unknown job "${job.name}" on ${REMINDERS_QUEUE}, skipping`);
    }
  }

  /** Validates job data and maps e-mail errors onto BullMQ's retry semantics. */
  private async runSend<T>(job: Job<unknown>, schema: z.ZodType<T>, send: (data: T) => Promise<unknown>): Promise<void> {
    const data = schema.safeParse(job.data);
    if (!data.success) {
      throw new UnrecoverableError(`Invalid ${job.name} job data: ${data.error.message}`);
    }
    try {
      await send(data.data);
    } catch (error) {
      this.logger.warn(
        `${job.name} job ${job.id ?? ""} attempt ${job.attemptsMade + 1} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      // UnrecoverableError tells BullMQ to skip the remaining attempts.
      if (error instanceof EmailSendError && !error.retryable) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }
}
