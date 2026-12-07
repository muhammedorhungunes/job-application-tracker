import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { InterviewsController } from "./interviews.controller";
import { InterviewsRepository } from "./interviews.repository";
import { InterviewsService } from "./interviews.service";
import { UpcomingInterviewsController } from "./upcoming-interviews.controller";

@Module({
  // For AccessTokenGuard, same as ApplicationsModule.
  imports: [AuthModule],
  controllers: [InterviewsController, UpcomingInterviewsController],
  providers: [InterviewsService, InterviewsRepository],
  // CalendarFeedModule serves the same interviews to calendar subscriptions.
  exports: [InterviewsService],
})
export class InterviewsModule {}
