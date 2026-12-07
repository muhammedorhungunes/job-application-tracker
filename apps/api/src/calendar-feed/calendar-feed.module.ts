import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { InterviewsModule } from "../interviews/interviews.module";
import { CalendarFeedController } from "./calendar-feed.controller";
import { CalendarFeedRepository } from "./calendar-feed.repository";
import { CalendarFeedService } from "./calendar-feed.service";

@Module({
  // AuthModule for AccessTokenGuard; InterviewsModule builds the calendar itself.
  imports: [AuthModule, InterviewsModule],
  controllers: [CalendarFeedController],
  providers: [CalendarFeedService, CalendarFeedRepository],
})
export class CalendarFeedModule {}
