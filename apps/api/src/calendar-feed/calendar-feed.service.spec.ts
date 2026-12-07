import { createHash } from "node:crypto";
import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { CalendarFeedTokenSchema } from "@job-tracker/types";
import { InterviewsService } from "../interviews/interviews.service";
import { CalendarFeedRepository } from "./calendar-feed.repository";
import { CalendarFeedService } from "./calendar-feed.service";

describe("CalendarFeedService", () => {
  let service: CalendarFeedService;
  let repository: jest.Mocked<CalendarFeedRepository>;
  let interviews: jest.Mocked<InterviewsService>;

  const now = new Date("2026-12-08T10:00:00.000Z");
  const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
  const validToken = "A".repeat(43);

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        CalendarFeedService,
        {
          provide: CalendarFeedRepository,
          useValue: {
            userExists: jest.fn().mockResolvedValue(true),
            setToken: jest.fn(),
            clearToken: jest.fn(),
            findUserIdByTokenHash: jest.fn(),
          },
        },
        { provide: InterviewsService, useValue: { calendarFeedForUser: jest.fn() } },
      ],
    }).compile();

    service = module.get(CalendarFeedService);
    repository = module.get(CalendarFeedRepository);
    interviews = module.get(InterviewsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe("create", () => {
    it("returns a fresh token and stores only its SHA-256 hash", async () => {
      const result = await service.create("user-1", now);

      expect(CalendarFeedTokenSchema.safeParse(result.token).success).toBe(true);
      expect(result.createdAt).toBe("2026-12-08T10:00:00.000Z");
      expect(repository.setToken).toHaveBeenCalledWith("user-1", sha256(result.token), now);
      expect(repository.setToken.mock.calls[0]?.[1]).not.toContain(result.token);
    });

    it("gives a different token each time, replacing the stored hash", async () => {
      const first = await service.create("user-1", now);
      const second = await service.create("user-1", now);

      expect(second.token).not.toBe(first.token);
      expect(repository.setToken).toHaveBeenLastCalledWith("user-1", sha256(second.token), now);
    });

    it("throws NotFoundException for a deleted user without writing", async () => {
      repository.userExists.mockResolvedValue(false);

      await expect(service.create("gone", now)).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.setToken).not.toHaveBeenCalled();
    });
  });

  describe("remove", () => {
    it("clears the token", async () => {
      await service.remove("user-1");
      expect(repository.clearToken).toHaveBeenCalledWith("user-1");
    });

    it("throws NotFoundException for a deleted user", async () => {
      repository.userExists.mockResolvedValue(false);

      await expect(service.remove("gone")).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.clearToken).not.toHaveBeenCalled();
    });
  });

  describe("feed", () => {
    it("looks the token up by hash and returns that user's calendar", async () => {
      repository.findUserIdByTokenHash.mockResolvedValue("user-1");
      interviews.calendarFeedForUser.mockResolvedValue("BEGIN:VCALENDAR");

      await expect(service.feed(validToken, now)).resolves.toBe("BEGIN:VCALENDAR");
      expect(repository.findUserIdByTokenHash).toHaveBeenCalledWith(sha256(validToken));
      expect(interviews.calendarFeedForUser).toHaveBeenCalledWith("user-1", now);
    });

    it("throws NotFoundException for an unknown, revoked or deleted user's token", async () => {
      repository.findUserIdByTokenHash.mockResolvedValue(null);

      await expect(service.feed(validToken, now)).rejects.toBeInstanceOf(NotFoundException);
      expect(interviews.calendarFeedForUser).not.toHaveBeenCalled();
    });

    it("throws NotFoundException for a malformed token without a lookup", async () => {
      await expect(service.feed("not-a-token", now)).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.findUserIdByTokenHash).not.toHaveBeenCalled();
    });
  });
});
