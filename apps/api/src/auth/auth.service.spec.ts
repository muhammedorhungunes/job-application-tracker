import { getQueueToken } from "@nestjs/bullmq";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import { BadRequestException, ConflictException, UnauthorizedException } from "@nestjs/common";
import { hashToken } from "../common/crypto/token-hash";
import { REMINDERS_QUEUE } from "../notifications/notifications.constants";
import { AuthService, PASSWORD_RESET_COOLDOWN_MS } from "./auth.service";
import { AuthRepository } from "./auth.repository";
import { AppConfigService } from "../config/app-config.service";

jest.mock("argon2", () => ({
  hash: jest.fn(async (value: string) => `hashed:${value}`),
  verify: jest.fn(async (hash: string, value: string) => hash === `hashed:${value}`),
}));

describe("AuthService", () => {
  let authService: AuthService;
  let authRepository: jest.Mocked<AuthRepository>;
  let jwtService: jest.Mocked<JwtService>;
  let queue: { add: jest.Mock };

  const fakeUser = {
    id: "user-1",
    email: "a@test.com",
    passwordHash: "hashed:password123",
    name: "A",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    timeZone: null,
    staleDigestEnabled: true,
    staleDays: null,
    interviewRemindersEnabled: true,
    followUpRemindersEnabled: true,
    calendarFeedTokenHash: null,
    calendarFeedCreatedAt: null,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    passwordResetRequestedAt: null as Date | null,
  };

  beforeEach(async () => {
    queue = { add: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: AuthRepository,
          useValue: {
            findUserByEmail: jest.fn(),
            findUserById: jest.fn(),
            createUser: jest.fn(),
            createRefreshToken: jest.fn(),
            findRefreshTokenById: jest.fn(),
            revokeRefreshToken: jest.fn(),
            revokeAllRefreshTokensForUser: jest.fn(),
            markPasswordResetRequested: jest.fn(),
            setPasswordResetToken: jest.fn(),
            findUserByPasswordResetToken: jest.fn(),
            completePasswordReset: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn(() => "signed.jwt.token"),
            verify: jest.fn(),
          },
        },
        {
          provide: AppConfigService,
          useValue: {
            jwtAccessSecret: "access-secret",
            jwtAccessTtl: "15m",
            jwtRefreshSecret: "refresh-secret",
            jwtRefreshTtl: "30d",
            passwordResetTtlMinutes: 60,
          },
        },
        { provide: getQueueToken(REMINDERS_QUEUE), useValue: queue },
      ],
    }).compile();

    authService = module.get(AuthService);
    authRepository = module.get(AuthRepository);
    jwtService = module.get(JwtService);
  });

  afterEach(() => jest.clearAllMocks());

  describe("register", () => {
    it("creates a user and issues tokens when the email is free", async () => {
      authRepository.findUserByEmail.mockResolvedValue(null);
      authRepository.createUser.mockResolvedValue(fakeUser);

      const result = await authService.register({
        email: "a@test.com",
        password: "password123",
        name: "A",
      });

      expect(authRepository.createUser).toHaveBeenCalledWith({
        email: "a@test.com",
        passwordHash: "hashed:password123",
        name: "A",
      });
      expect(result.user).toEqual({ id: "user-1", email: "a@test.com", name: "A" });
      expect(result.tokens.accessToken).toBe("signed.jwt.token");
      expect(authRepository.createRefreshToken).toHaveBeenCalled();
      expect(jwtService.sign).toHaveBeenCalledWith(
        { sub: "user-1", email: "a@test.com" },
        expect.objectContaining({ secret: "access-secret" }),
      );
    });

    it("rejects registration when the email is already taken", async () => {
      authRepository.findUserByEmail.mockResolvedValue(fakeUser);

      await expect(
        authService.register({ email: "a@test.com", password: "password123", name: "A" }),
      ).rejects.toThrow(ConflictException);
      expect(authRepository.createUser).not.toHaveBeenCalled();
    });
  });

  describe("login", () => {
    it("issues tokens for a valid email/password pair", async () => {
      authRepository.findUserByEmail.mockResolvedValue(fakeUser);

      const result = await authService.login({ email: "a@test.com", password: "password123" });

      expect(result.user.id).toBe("user-1");
      expect(authRepository.createRefreshToken).toHaveBeenCalled();
    });

    it("rejects an unknown email", async () => {
      authRepository.findUserByEmail.mockResolvedValue(null);

      await expect(
        authService.login({ email: "nobody@test.com", password: "password123" }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("rejects a wrong password", async () => {
      authRepository.findUserByEmail.mockResolvedValue(fakeUser);

      await expect(
        authService.login({ email: "a@test.com", password: "wrong-password" }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe("refresh", () => {
    const validRow = {
      id: "token-1",
      userId: "user-1",
      tokenHash: "hashed:raw-refresh-token",
      expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      revokedAt: null,
      createdAt: new Date(),
    };

    it("rotates the token and issues a new pair when the presented token is valid", async () => {
      authRepository.findRefreshTokenById.mockResolvedValue(validRow);
      authRepository.findUserById.mockResolvedValue(fakeUser);

      const tokens = await authService.refresh("raw-refresh-token", { sub: "user-1", jti: "token-1" });

      expect(authRepository.revokeRefreshToken).toHaveBeenCalledWith("token-1");
      expect(tokens.accessToken).toBe("signed.jwt.token");
    });

    it("revokes every session and rejects when a revoked token is replayed", async () => {
      authRepository.findRefreshTokenById.mockResolvedValue({
        ...validRow,
        revokedAt: new Date(),
      });

      await expect(
        authService.refresh("raw-refresh-token", { sub: "user-1", jti: "token-1" }),
      ).rejects.toThrow(UnauthorizedException);
      expect(authRepository.revokeAllRefreshTokensForUser).toHaveBeenCalledWith("user-1");
    });

    it("rejects an unknown token id", async () => {
      authRepository.findRefreshTokenById.mockResolvedValue(null);

      await expect(
        authService.refresh("raw-refresh-token", { sub: "user-1", jti: "missing" }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("rejects an expired token", async () => {
      authRepository.findRefreshTokenById.mockResolvedValue({
        ...validRow,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(
        authService.refresh("raw-refresh-token", { sub: "user-1", jti: "token-1" }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe("requestPasswordReset", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");

    it("marks the request and queues the e-mail job", async () => {
      authRepository.findUserByEmail.mockResolvedValue(fakeUser);

      await authService.requestPasswordReset({ email: "a@test.com" }, now);

      expect(authRepository.markPasswordResetRequested).toHaveBeenCalledWith("user-1", now);
      expect(queue.add).toHaveBeenCalledWith(
        "send-password-reset",
        { userId: "user-1", requestedAt: now.toISOString() },
        expect.objectContaining({ jobId: `password-reset-user-1-${now.getTime()}`, removeOnComplete: true }),
      );
    });

    it("does nothing for an unknown e-mail", async () => {
      authRepository.findUserByEmail.mockResolvedValue(null);

      await authService.requestPasswordReset({ email: "nobody@test.com" }, now);

      expect(authRepository.markPasswordResetRequested).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it("does nothing within the cooldown after the last request", async () => {
      authRepository.findUserByEmail.mockResolvedValue({
        ...fakeUser,
        passwordResetRequestedAt: new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS + 1000),
      });

      await authService.requestPasswordReset({ email: "a@test.com" }, now);

      expect(queue.add).not.toHaveBeenCalled();
    });

    it("queues again once the cooldown has passed", async () => {
      authRepository.findUserByEmail.mockResolvedValue({
        ...fakeUser,
        passwordResetRequestedAt: new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS),
      });

      await authService.requestPasswordReset({ email: "a@test.com" }, now);

      expect(queue.add).toHaveBeenCalledTimes(1);
    });
  });

  describe("issuePasswordResetToken", () => {
    const requestedAt = new Date("2026-12-09T10:00:00.000Z");
    const now = new Date("2026-12-09T10:00:05.000Z");
    const job = { userId: "user-1", requestedAt: requestedAt.toISOString() };

    it("stores the hash of a fresh token and returns the token with its expiry", async () => {
      authRepository.findUserById.mockResolvedValue({ ...fakeUser, passwordResetRequestedAt: requestedAt });
      authRepository.setPasswordResetToken.mockResolvedValue(true);

      const issued = await authService.issuePasswordResetToken(job, now);

      expect(issued).toEqual({
        email: "a@test.com",
        name: "A",
        token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      });
      expect(authRepository.setPasswordResetToken).toHaveBeenCalledWith(
        "user-1",
        requestedAt,
        hashToken(issued!.token),
        issued!.expiresAt,
      );
    });

    it("skips a job whose request was replaced by a newer one", async () => {
      authRepository.findUserById.mockResolvedValue({
        ...fakeUser,
        passwordResetRequestedAt: new Date("2026-12-09T10:05:00.000Z"),
      });

      expect(await authService.issuePasswordResetToken(job, now)).toBeNull();
      expect(authRepository.setPasswordResetToken).not.toHaveBeenCalled();
    });

    it("skips a job for a user that no longer exists", async () => {
      authRepository.findUserById.mockResolvedValue(null);

      expect(await authService.issuePasswordResetToken(job, now)).toBeNull();
    });

    it("returns null when a newer request won the race to store its token", async () => {
      authRepository.findUserById.mockResolvedValue({ ...fakeUser, passwordResetRequestedAt: requestedAt });
      authRepository.setPasswordResetToken.mockResolvedValue(false);

      expect(await authService.issuePasswordResetToken(job, now)).toBeNull();
    });
  });

  describe("resetPassword", () => {
    const token = "a".repeat(43);
    const now = new Date("2026-12-09T10:30:00.000Z");

    it("sets the new password hash for a valid token", async () => {
      authRepository.findUserByPasswordResetToken.mockResolvedValue({ id: "user-1" });
      authRepository.completePasswordReset.mockResolvedValue(true);

      await authService.resetPassword({ token, password: "new-password" }, now);

      expect(authRepository.findUserByPasswordResetToken).toHaveBeenCalledWith(hashToken(token), now);
      expect(authRepository.completePasswordReset).toHaveBeenCalledWith(
        "user-1",
        hashToken(token),
        "hashed:new-password",
      );
    });

    it("rejects an unknown or expired token", async () => {
      authRepository.findUserByPasswordResetToken.mockResolvedValue(null);

      await expect(authService.resetPassword({ token, password: "new-password" }, now)).rejects.toThrow(
        BadRequestException,
      );
      expect(authRepository.completePasswordReset).not.toHaveBeenCalled();
    });

    it("rejects a token that was used in the meantime", async () => {
      authRepository.findUserByPasswordResetToken.mockResolvedValue({ id: "user-1" });
      authRepository.completePasswordReset.mockResolvedValue(false);

      await expect(authService.resetPassword({ token, password: "new-password" }, now)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
