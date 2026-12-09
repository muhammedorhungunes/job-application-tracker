import { randomUUID } from "node:crypto";
import { InjectQueue } from "@nestjs/bullmq";
import { BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import type { Queue } from "bullmq";
import type {
  AuthUser,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from "@job-tracker/types";
import { generateUrlToken, hashToken } from "../common/crypto/token-hash";
import { AppConfigService } from "../config/app-config.service";
import {
  REMINDERS_QUEUE,
  SEND_PASSWORD_RESET_JOB,
  type SendPasswordResetJobData,
} from "../notifications/notifications.constants";
import { AuthRepository } from "./auth.repository";
import { addDuration, parseDurationSeconds } from "./duration.util";
import type { AccessTokenPayload, IssuedTokens, RefreshTokenPayload } from "./auth.types";

/** A second reset e-mail for the same account is not sent within this time. */
export const PASSWORD_RESET_COOLDOWN_MS = 2 * 60 * 1000;

const INVALID_RESET_LINK = "Reset link is invalid or expired";

export interface IssuedPasswordReset {
  email: string;
  name: string;
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    @InjectQueue(REMINDERS_QUEUE) private readonly queue: Queue<SendPasswordResetJobData>,
  ) {}

  async register(input: RegisterInput): Promise<{ user: AuthUser; tokens: IssuedTokens }> {
    const existing = await this.authRepository.findUserByEmail(input.email);
    if (existing) {
      throw new ConflictException("A user with this email already exists");
    }

    const passwordHash = await argon2.hash(input.password);
    const user = await this.authRepository.createUser({
      email: input.email,
      passwordHash,
      name: input.name,
    });

    const tokens = await this.issueTokens(user.id, user.email);
    return { user: this.toAuthUser(user), tokens };
  }

  async login(input: LoginInput): Promise<{ user: AuthUser; tokens: IssuedTokens }> {
    const user = await this.authRepository.findUserByEmail(input.email);
    if (!user || !(await argon2.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const tokens = await this.issueTokens(user.id, user.email);
    return { user: this.toAuthUser(user), tokens };
  }

  async refresh(rawRefreshToken: string, payload: RefreshTokenPayload): Promise<IssuedTokens> {
    const tokenRow = await this.authRepository.findRefreshTokenById(payload.jti);
    if (!tokenRow || tokenRow.expiresAt < new Date()) {
      throw new UnauthorizedException("Refresh token is invalid or expired");
    }

    if (tokenRow.revokedAt) {
      // Reuse of an already-rotated token: treat as a stolen token and burn
      // every session this user has, forcing a fresh login everywhere.
      await this.authRepository.revokeAllRefreshTokensForUser(tokenRow.userId);
      throw new UnauthorizedException("Refresh token reuse detected");
    }

    const presentedMatches = await argon2.verify(tokenRow.tokenHash, rawRefreshToken);
    if (!presentedMatches) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    const user = await this.authRepository.findUserById(tokenRow.userId);
    if (!user) {
      throw new UnauthorizedException("User no longer exists");
    }

    await this.authRepository.revokeRefreshToken(tokenRow.id);
    return this.issueTokens(user.id, user.email);
  }

  async logout(payload: RefreshTokenPayload): Promise<void> {
    await this.authRepository.revokeRefreshToken(payload.jti);
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new UnauthorizedException("User no longer exists");
    }
    return this.toAuthUser(user);
  }

  /**
   * Queues a reset e-mail. Says nothing about whether the account exists: the
   * caller answers the same way for unknown e-mails and during the cooldown.
   */
  async requestPasswordReset(input: ForgotPasswordInput, now: Date = new Date()): Promise<void> {
    const user = await this.authRepository.findUserByEmail(input.email);
    if (!user) return;
    const last = user.passwordResetRequestedAt;
    if (last && now.getTime() - last.getTime() < PASSWORD_RESET_COOLDOWN_MS) {
      this.logger.log(`Password reset for user ${user.id} skipped: cooldown`);
      return;
    }

    await this.authRepository.markPasswordResetRequested(user.id, now);
    await this.queue.add(
      SEND_PASSWORD_RESET_JOB,
      { userId: user.id, requestedAt: now.toISOString() },
      {
        jobId: `password-reset-${user.id}-${now.getTime()}`,
        attempts: 3,
        backoff: { type: "exponential", delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  }

  /**
   * Run by the e-mail job: creates the link's token if the job still belongs
   * to the user's latest request, replacing any earlier link. A retry creates
   * a fresh token, so the e-mail that finally goes out always has a working one.
   */
  async issuePasswordResetToken(job: SendPasswordResetJobData, now: Date = new Date()): Promise<IssuedPasswordReset | null> {
    const user = await this.authRepository.findUserById(job.userId);
    if (!user || user.passwordResetRequestedAt?.toISOString() !== job.requestedAt) {
      return null;
    }

    const token = generateUrlToken();
    const expiresAt = new Date(now.getTime() + this.config.passwordResetTtlMinutes * 60 * 1000);
    const stored = await this.authRepository.setPasswordResetToken(
      user.id,
      user.passwordResetRequestedAt,
      hashToken(token),
      expiresAt,
    );
    return stored ? { email: user.email, name: user.name, token, expiresAt } : null;
  }

  /** Unknown, expired and already used tokens are the same 400. Logs out every session on success. */
  async resetPassword(input: ResetPasswordInput, now: Date = new Date()): Promise<void> {
    const tokenHash = hashToken(input.token);
    const user = await this.authRepository.findUserByPasswordResetToken(tokenHash, now);
    if (!user) {
      throw new BadRequestException(INVALID_RESET_LINK);
    }

    const passwordHash = await argon2.hash(input.password);
    if (!(await this.authRepository.completePasswordReset(user.id, tokenHash, passwordHash))) {
      throw new BadRequestException(INVALID_RESET_LINK);
    }
  }

  /** False for unknown and deleted users (the soft-delete extension filters them). */
  async isActiveUser(userId: string): Promise<boolean> {
    return this.authRepository.userExists(userId);
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    return this.jwtService.verify<AccessTokenPayload>(token, {
      secret: this.config.jwtAccessSecret,
    });
  }

  verifyRefreshToken(token: string): RefreshTokenPayload {
    return this.jwtService.verify<RefreshTokenPayload>(token, {
      secret: this.config.jwtRefreshSecret,
    });
  }

  private async issueTokens(userId: string, email: string): Promise<IssuedTokens> {
    const accessToken = this.jwtService.sign({ sub: userId, email } satisfies AccessTokenPayload, {
      secret: this.config.jwtAccessSecret,
      // A plain number is seconds (jsonwebtoken convention); our own
      // duration parser is the single source of truth for both this and
      // the RefreshToken row's expiresAt below, rather than relying on
      // jsonwebtoken's own (differently-typed) "15m"-style string parsing.
      expiresIn: parseDurationSeconds(this.config.jwtAccessTtl),
    });

    // The refresh JWT's `jti` is the RefreshToken row's id, generated up
    // front so it can be embedded before signing.
    const refreshTokenId = randomUUID();
    const refreshToken = this.jwtService.sign(
      { sub: userId, jti: refreshTokenId } satisfies RefreshTokenPayload,
      { secret: this.config.jwtRefreshSecret, expiresIn: parseDurationSeconds(this.config.jwtRefreshTtl) },
    );

    await this.authRepository.createRefreshToken({
      id: refreshTokenId,
      userId,
      tokenHash: await argon2.hash(refreshToken),
      expiresAt: addDuration(new Date(), this.config.jwtRefreshTtl),
    });

    return {
      accessToken,
      accessTokenTtl: this.config.jwtAccessTtl,
      refreshToken,
      refreshTokenTtl: this.config.jwtRefreshTtl,
    };
  }

  private toAuthUser(user: { id: string; email: string; name: string }): AuthUser {
    return { id: user.id, email: user.email, name: user.name };
  }
}
