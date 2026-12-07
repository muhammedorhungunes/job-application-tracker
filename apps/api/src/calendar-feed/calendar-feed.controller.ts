import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post, UseGuards } from "@nestjs/common";
import type { CalendarFeedCreated } from "@job-tracker/types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import type { AccessTokenPayload } from "../auth/auth.types";
import { CalendarFeedService } from "./calendar-feed.service";

/**
 * The interview calendar as a subscription URL. Calendar apps can't send the
 * auth cookies, so the feed itself is authorised by the secret token in its
 * path; creating and revoking the token need a normal session.
 */
@Controller("calendar-feed")
export class CalendarFeedController {
  constructor(private readonly calendarFeedService: CalendarFeedService) {}

  @Post()
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AccessTokenPayload): Promise<CalendarFeedCreated> {
    return this.calendarFeedService.create(user.sub);
  }

  @Delete()
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.calendarFeedService.remove(user.sub);
  }

  // Token format is checked in the service, where a bad one is a plain 404.
  @Get(":token.ics")
  @Header("Content-Type", "text/calendar; charset=utf-8")
  @Header("Cache-Control", "no-store")
  async feed(@Param("token") token: string): Promise<string> {
    return this.calendarFeedService.feed(token);
  }
}
