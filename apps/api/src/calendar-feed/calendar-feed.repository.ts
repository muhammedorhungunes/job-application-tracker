import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

/** The only place in the calendar-feed module that touches Prisma directly. */
@Injectable()
export class CalendarFeedRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Soft-deleted users are filtered by the extension. */
  async userExists(userId: string): Promise<boolean> {
    const user = await this.prisma.client.user.findFirst({ where: { id: userId }, select: { id: true } });
    return user !== null;
  }

  /** Replaces any earlier token, so the old link stops working at once. */
  async setToken(userId: string, tokenHash: string, createdAt: Date): Promise<void> {
    await this.prisma.client.user.update({
      where: { id: userId },
      data: { calendarFeedTokenHash: tokenHash, calendarFeedCreatedAt: createdAt },
    });
  }

  async clearToken(userId: string): Promise<void> {
    await this.prisma.client.user.update({
      where: { id: userId },
      data: { calendarFeedTokenHash: null, calendarFeedCreatedAt: null },
    });
  }

  /** The owner of a token hash; null for an unknown hash or a deleted user. */
  async findUserIdByTokenHash(tokenHash: string): Promise<string | null> {
    const user = await this.prisma.client.user.findFirst({
      where: { calendarFeedTokenHash: tokenHash },
      select: { id: true },
    });
    return user?.id ?? null;
  }
}
