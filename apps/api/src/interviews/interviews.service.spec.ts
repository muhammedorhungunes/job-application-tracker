import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppConfigService } from "../config/app-config.service";
import { InterviewsRepository, type InterviewRow, type UpcomingInterviewRow } from "./interviews.repository";
import { InterviewsService } from "./interviews.service";

describe("InterviewsService", () => {
  let service: InterviewsService;
  let repository: jest.Mocked<InterviewsRepository>;

  const row: InterviewRow = {
    id: "int-1",
    kind: "TECHNICAL",
    scheduledAt: new Date("2026-11-12T11:00:00.000Z"),
    notes: null,
    createdAt: new Date("2026-11-09T10:00:00.000Z"),
    updatedAt: new Date("2026-11-09T10:00:00.000Z"),
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        InterviewsService,
        {
          provide: InterviewsRepository,
          useValue: {
            findApplicationForUser: jest.fn(),
            findManyByApplicationId: jest.fn(),
            findUpcomingForUser: jest.fn(),
            findByIdForApplication: jest.fn(),
            findWithApplicationById: jest.fn(),
            create: jest.fn(),
            update: jest.fn(),
            cancel: jest.fn(),
          },
        },
        { provide: AppConfigService, useValue: { webOrigin: "https://tracker.example/" } },
      ],
    }).compile();

    service = module.get(InterviewsService);
    repository = module.get(InterviewsRepository);
  });

  afterEach(() => jest.clearAllMocks());

  describe("listUpcoming", () => {
    it("looks from an hour ago to `days` ahead and includes the application", async () => {
      repository.findUpcomingForUser.mockResolvedValue([
        {
          ...row,
          application: { id: "app-1", position: "Engineer", status: "INTERVIEWING", company: { id: "co-1", name: "Acme" } },
        },
      ]);

      const result = await service.listUpcoming("user-1", 7, new Date("2026-11-10T12:00:00.000Z"));

      expect(repository.findUpcomingForUser).toHaveBeenCalledWith(
        "user-1",
        new Date("2026-11-10T11:00:00.000Z"),
        new Date("2026-11-17T12:00:00.000Z"),
      );
      expect(result).toEqual([
        expect.objectContaining({
          id: "int-1",
          scheduledAt: "2026-11-12T11:00:00.000Z",
          application: { id: "app-1", position: "Engineer", status: "INTERVIEWING", company: { id: "co-1", name: "Acme" } },
        }),
      ]);
    });
  });

  describe("calendarForUser", () => {
    it("exports every interview from an hour ago on, with no end to the window", async () => {
      const upcoming: UpcomingInterviewRow = {
        ...row,
        application: { id: "app-1", position: "Engineer", status: "INTERVIEWING", company: { id: "co-1", name: "Acme" } },
      };
      repository.findUpcomingForUser.mockResolvedValue([upcoming]);

      const ics = await service.calendarForUser("user-1", new Date("2026-11-10T12:00:00.000Z"));

      expect(repository.findUpcomingForUser).toHaveBeenCalledWith("user-1", new Date("2026-11-10T11:00:00.000Z"));
      expect(ics).toContain("UID:interview-int-1@job-application-tracker");
      expect(ics).toContain("URL:https://tracker.example/applications/app-1");
    });
  });

  describe("calendarFeedForUser", () => {
    it("reaches back 30 days, with no end to the window, and names the calendar", async () => {
      const upcoming: UpcomingInterviewRow = {
        ...row,
        application: { id: "app-1", position: "Engineer", status: "INTERVIEWING", company: { id: "co-1", name: "Acme" } },
      };
      repository.findUpcomingForUser.mockResolvedValue([upcoming]);

      const ics = await service.calendarFeedForUser("user-1", new Date("2026-11-10T12:00:00.000Z"));

      expect(repository.findUpcomingForUser).toHaveBeenCalledWith("user-1", new Date("2026-10-11T12:00:00.000Z"));
      expect(ics).toContain("X-WR-CALNAME:Job interviews");
      expect(ics).toContain("UID:interview-int-1@job-application-tracker");
    });
  });

  describe("calendarForInterview", () => {
    it("checks ownership and exports the one interview", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findWithApplicationById.mockResolvedValue({
        ...row,
        application: { id: "app-1", position: "Engineer", status: "INTERVIEWING", company: { id: "co-1", name: "Acme" } },
      });

      const ics = await service.calendarForInterview("user-1", "app-1", "int-1");

      expect(repository.findApplicationForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(repository.findWithApplicationById).toHaveBeenCalledWith("int-1", "app-1");
      expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    });

    it("throws NotFoundException for an application that isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(service.calendarForInterview("user-1", "app-1", "int-1")).rejects.toThrow(NotFoundException);
      expect(repository.findWithApplicationById).not.toHaveBeenCalled();
    });

    it("throws NotFoundException for a cancelled or unknown interview", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findWithApplicationById.mockResolvedValue(null);

      await expect(service.calendarForInterview("user-1", "app-1", "int-1")).rejects.toThrow(NotFoundException);
    });
  });

  describe("list", () => {
    it("checks ownership and maps rows into the API shape", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findManyByApplicationId.mockResolvedValue([row]);

      const result = await service.list("user-1", "app-1");

      expect(repository.findApplicationForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(result).toEqual([
        {
          id: "int-1",
          kind: "TECHNICAL",
          scheduledAt: "2026-11-12T11:00:00.000Z",
          notes: null,
          createdAt: "2026-11-09T10:00:00.000Z",
          updatedAt: "2026-11-09T10:00:00.000Z",
        },
      ]);
    });

    it("throws NotFoundException for an application that isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(service.list("user-1", "app-1")).rejects.toThrow(NotFoundException);
      expect(repository.findManyByApplicationId).not.toHaveBeenCalled();
    });
  });

  describe("create", () => {
    it("stores the interview with a timeline entry", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.create.mockResolvedValue(row);

      await service.create("user-1", "app-1", { kind: "TECHNICAL", scheduledAt: "2026-11-12T11:00:00.000Z" });

      expect(repository.create).toHaveBeenCalledWith(
        "app-1",
        { kind: "TECHNICAL", scheduledAt: new Date("2026-11-12T11:00:00.000Z"), notes: null },
        { type: "INTERVIEW_SCHEDULED", description: "Technical interview scheduled" },
      );
    });

    it("throws NotFoundException without writing for an application that isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(
        service.create("user-1", "app-1", { kind: "PHONE", scheduledAt: "2026-11-12T11:00:00.000Z" }),
      ).rejects.toThrow(NotFoundException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    beforeEach(() => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findByIdForApplication.mockResolvedValue(row);
      repository.update.mockResolvedValue(row);
    });

    it("logs a reschedule when the time changes, using the new kind if one was sent", async () => {
      await service.update("user-1", "app-1", "int-1", { kind: "ONSITE", scheduledAt: "2026-11-13T09:00:00.000Z" });

      expect(repository.update).toHaveBeenCalledWith(
        "int-1",
        "app-1",
        { kind: "ONSITE", scheduledAt: new Date("2026-11-13T09:00:00.000Z") },
        { type: "INTERVIEW_SCHEDULED", description: "Onsite interview rescheduled" },
      );
    });

    it("doesn't log anything when only the notes change or the same time is sent", async () => {
      await service.update("user-1", "app-1", "int-1", { notes: null });
      expect(repository.update).toHaveBeenLastCalledWith("int-1", "app-1", { notes: null }, null);

      await service.update("user-1", "app-1", "int-1", { scheduledAt: "2026-11-12T11:00:00.000Z" });
      expect(repository.update).toHaveBeenLastCalledWith(
        "int-1",
        "app-1",
        { scheduledAt: new Date("2026-11-12T11:00:00.000Z") },
        null,
      );
    });

    it("throws NotFoundException for an interview that isn't on that application", async () => {
      repository.findByIdForApplication.mockResolvedValue(null);

      await expect(service.update("user-1", "app-1", "int-x", { notes: "x" })).rejects.toThrow(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe("cancel", () => {
    it("soft-deletes the interview with a timeline entry naming its kind", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findByIdForApplication.mockResolvedValue({ ...row, kind: "PHONE" });

      await service.cancel("user-1", "app-1", "int-1");

      expect(repository.findByIdForApplication).toHaveBeenCalledWith("int-1", "app-1");
      expect(repository.cancel).toHaveBeenCalledWith("int-1", "app-1", {
        type: "INTERVIEW_CANCELLED",
        description: "Phone interview cancelled",
      });
    });

    it("throws NotFoundException for an application that isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(service.cancel("user-1", "app-1", "int-1")).rejects.toThrow(NotFoundException);
      expect(repository.cancel).not.toHaveBeenCalled();
    });
  });
});
