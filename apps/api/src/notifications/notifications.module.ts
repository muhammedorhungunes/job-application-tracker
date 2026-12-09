import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { emailSenderProvider } from "./email/email-sender.provider";
import { FollowUpRemindersRepository } from "./follow-up-reminders.repository";
import { FollowUpRemindersService } from "./follow-up-reminders.service";
import { InterviewRemindersRepository } from "./interview-reminders.repository";
import { InterviewRemindersService } from "./interview-reminders.service";
import { REMINDERS_QUEUE } from "./notifications.constants";
import { PasswordResetEmailService } from "./password-reset-email.service";
import { RemindersProcessor } from "./reminders.processor";
import { RemindersRepository } from "./reminders.repository";
import { RemindersScheduler } from "./reminders.scheduler";
import { RemindersService } from "./reminders.service";

@Module({
  imports: [AuthModule, BullModule.registerQueue({ name: REMINDERS_QUEUE })],
  providers: [
    emailSenderProvider,
    RemindersRepository,
    RemindersService,
    InterviewRemindersRepository,
    InterviewRemindersService,
    FollowUpRemindersRepository,
    FollowUpRemindersService,
    PasswordResetEmailService,
    RemindersProcessor,
    RemindersScheduler,
  ],
})
export class NotificationsModule {}
