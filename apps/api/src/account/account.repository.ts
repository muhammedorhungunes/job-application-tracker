import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

// Nested selects bypass the soft-delete extension, so each child list filters
// deletedAt itself. Applications are deliberately not filtered: archived ones
// are still the user's data and are exported with their archive date.
const notDeleted = { where: { deletedAt: null }, orderBy: { createdAt: "asc" } } as const;

const exportSelect = {
  email: true,
  name: true,
  createdAt: true,
  timeZone: true,
  staleDigestEnabled: true,
  staleDays: true,
  interviewRemindersEnabled: true,
  followUpRemindersEnabled: true,
  tags: { where: { deletedAt: null }, orderBy: { name: "asc" }, select: { name: true, color: true } },
  applications: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      position: true,
      status: true,
      company: { select: { name: true, website: true } },
      source: true,
      url: true,
      appliedAt: true,
      notes: true,
      techStack: true,
      tags: { where: { deletedAt: null }, orderBy: { name: "asc" }, select: { name: true } },
      location: true,
      workMode: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      salaryPeriod: true,
      createdAt: true,
      updatedAt: true,
      deletedAt: true,
      activities: {
        ...notDeleted,
        select: { type: true, description: true, fromStatus: true, toStatus: true, createdAt: true },
      },
      interviews: {
        ...notDeleted,
        select: { kind: true, scheduledAt: true, notes: true, createdAt: true },
      },
      contacts: {
        ...notDeleted,
        select: {
          id: true,
          name: true,
          role: true,
          email: true,
          phone: true,
          linkedinUrl: true,
          notes: true,
          createdAt: true,
        },
      },
      followUps: {
        ...notDeleted,
        select: { dueDate: true, note: true, contactId: true, doneAt: true, createdAt: true },
      },
      // Metadata only: never select `data` here, the files can be large.
      attachments: {
        ...notDeleted,
        select: { kind: true, fileName: true, contentType: true, sizeBytes: true, createdAt: true },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type AccountExportRow = Prisma.UserGetPayload<{ select: typeof exportSelect }>;

/** Never a valid argon2 hash, so nothing can log in with it. */
const UNUSABLE_PASSWORD_HASH = "!deleted";

/** The only place in the account module that touches Prisma directly. */
@Injectable()
export class AccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Deleted users are filtered by the extension. */
  findForExport(userId: string): Promise<AccountExportRow | null> {
    return this.prisma.client.user.findFirst({ where: { id: userId }, select: exportSelect });
  }

  async findPasswordHash(userId: string): Promise<string | null> {
    const user = await this.prisma.client.user.findFirst({ where: { id: userId }, select: { passwordHash: true } });
    return user?.passwordHash ?? null;
  }

  /**
   * Soft-deletes the account, all at once: the user row is anonymised (which
   * frees the e-mail for a new registration) and its secrets cleared, every
   * application not yet archived, every AI parse and every tag gets
   * `deletedAt` (child rows are hidden with their application), and every
   * session is revoked.
   */
  async softDeleteAccount(userId: string, now: Date): Promise<void> {
    await this.prisma.client.$transaction([
      this.prisma.client.user.update({
        where: { id: userId },
        data: {
          deletedAt: now,
          email: `deleted-${userId}@deleted.invalid`,
          name: "Deleted user",
          passwordHash: UNUSABLE_PASSWORD_HASH,
          calendarFeedTokenHash: null,
          calendarFeedCreatedAt: null,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordResetRequestedAt: null,
        },
      }),
      this.prisma.client.application.updateMany({ where: { userId, deletedAt: null }, data: { deletedAt: now } }),
      this.prisma.client.jobPostingParse.updateMany({ where: { userId, deletedAt: null }, data: { deletedAt: now } }),
      this.prisma.client.tag.updateMany({ where: { userId, deletedAt: null }, data: { deletedAt: now } }),
      this.prisma.client.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
    ]);
  }
}
