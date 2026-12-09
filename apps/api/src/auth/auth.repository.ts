import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

/** The only place in the auth module that touches Prisma directly. */
@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserByEmail(email: string) {
    return this.prisma.client.user.findFirst({ where: { email } });
  }

  findUserById(id: string) {
    return this.prisma.client.user.findFirst({ where: { id } });
  }

  async userExists(id: string): Promise<boolean> {
    const user = await this.prisma.client.user.findFirst({ where: { id }, select: { id: true } });
    return user !== null;
  }

  createUser(data: { email: string; passwordHash: string; name: string }) {
    return this.prisma.client.user.create({ data });
  }

  createRefreshToken(data: { id: string; userId: string; tokenHash: string; expiresAt: Date }) {
    // RefreshToken isn't a soft-delete model, so it's queried via the raw
    // client rather than prisma.client (both point at the same extended
    // instance here, but this keeps intent explicit for auth infra rows).
    return this.prisma.client.refreshToken.create({ data });
  }

  findRefreshTokenById(id: string) {
    return this.prisma.client.refreshToken.findUnique({ where: { id } });
  }

  revokeRefreshToken(id: string) {
    return this.prisma.client.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  /** Starts a reset request; the queued e-mail job creates the token. */
  async markPasswordResetRequested(userId: string, requestedAt: Date): Promise<void> {
    await this.prisma.client.user.update({ where: { id: userId }, data: { passwordResetRequestedAt: requestedAt } });
  }

  /**
   * Stores the token hash only if `requestedAt` is still the user's latest
   * request, so an obsolete job can't overwrite a newer link. False otherwise.
   */
  async setPasswordResetToken(
    userId: string,
    requestedAt: Date,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.client.user.updateMany({
      where: { id: userId, passwordResetRequestedAt: requestedAt, deletedAt: null },
      data: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
    });
    return count === 1;
  }

  /** The user a still-valid token belongs to; deleted users are filtered by the extension. */
  findUserByPasswordResetToken(tokenHash: string, now: Date) {
    return this.prisma.client.user.findFirst({
      where: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { gt: now } },
      select: { id: true },
    });
  }

  /**
   * Sets the new password, consumes the token and logs out every session, all
   * or nothing. The token is part of the update's filter, so of two parallel
   * resets with the same link only one wins. Returns false if it was gone.
   */
  completePasswordReset(userId: string, tokenHash: string, passwordHash: string): Promise<boolean> {
    return this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: userId, passwordResetTokenHash: tokenHash, deletedAt: null },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordResetRequestedAt: null,
        },
      });
      if (count !== 1) return false;
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return true;
    });
  }

  revokeAllRefreshTokensForUser(userId: string) {
    return this.prisma.client.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
