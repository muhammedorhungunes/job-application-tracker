import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module";
import { AppConfigService } from "./config/app-config.service";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { ApplicationsModule } from "./applications/applications.module";
import { InterviewsModule } from "./interviews/interviews.module";
import { ContactsModule } from "./contacts/contacts.module";
import { FollowUpsModule } from "./follow-ups/follow-ups.module";
import { AttachmentsModule } from "./attachments/attachments.module";
import { AiModule } from "./ai/ai.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { SettingsModule } from "./settings/settings.module";
import { CalendarFeedModule } from "./calendar-feed/calendar-feed.module";
import { AccountModule } from "./account/account.module";
import { TagsModule } from "./tags/tags.module";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({ connection: { url: config.redisUrl } }),
    }),
    AuthModule,
    ApplicationsModule,
    InterviewsModule,
    ContactsModule,
    FollowUpsModule,
    AttachmentsModule,
    AiModule,
    NotificationsModule,
    SettingsModule,
    CalendarFeedModule,
    AccountModule,
    TagsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
