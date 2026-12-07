import { createHash, randomBytes } from "node:crypto";
import { Injectable, NotFoundException } from "@nestjs/common";
import { CalendarFeedTokenSchema, type CalendarFeedCreated } from "@job-tracker/types";
import { InterviewsService } from "../interviews/interviews.service";
import { CalendarFeedRepository } from "./calendar-feed.repository";

/**
 * SHA-256 rather than argon2: the token is 256 random bits, so a slow hash
 * adds nothing, and a deterministic one can be looked up by its unique index.
 */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class CalendarFeedService {
  constructor(
    private readonly repository: CalendarFeedRepository,
    private readonly interviewsService: InterviewsService,
  ) {}

  /** Creates the subscription token, replacing any earlier one. The plain token is returned only here. */
  async create(userId: string, now: Date = new Date()): Promise<CalendarFeedCreated> {
    await this.assertUserExists(userId);
    const token = randomBytes(32).toString("base64url");
    await this.repository.setToken(userId, hashToken(token), now);
    return { token, createdAt: now.toISOString() };
  }

  async remove(userId: string): Promise<void> {
    await this.assertUserExists(userId);
    await this.repository.clearToken(userId);
  }

  /**
   * The feed for a token from the URL. Malformed, unknown and revoked tokens
   * are all the same 404, so a response says nothing about which it was.
   */
  async feed(token: string, now: Date = new Date()): Promise<string> {
    const parsed = CalendarFeedTokenSchema.safeParse(token);
    const userId = parsed.success ? await this.repository.findUserIdByTokenHash(hashToken(parsed.data)) : null;
    if (!userId) {
      throw new NotFoundException("Calendar not found");
    }
    return this.interviewsService.calendarFeedForUser(userId, now);
  }

  // A deleted user would otherwise surface as Prisma's "record not found".
  private async assertUserExists(userId: string): Promise<void> {
    if (!(await this.repository.userExists(userId))) {
      throw new NotFoundException("User not found");
    }
  }
}
