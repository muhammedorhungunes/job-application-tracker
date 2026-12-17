import { Test } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma, type Company } from "@prisma/client";
import { AppConfigService } from "../config/app-config.service";
import { ApplicationsService } from "./applications.service";
import { ApplicationsRepository, type ApplicationWithCompany } from "./applications.repository";

describe("ApplicationsService", () => {
  let applicationsService: ApplicationsService;
  let applicationsRepository: jest.Mocked<ApplicationsRepository>;

  const fakeRow: ApplicationWithCompany = {
    id: "app-1",
    userId: "user-1",
    companyId: "company-1",
    position: "Backend Engineer",
    status: "APPLIED",
    source: "LinkedIn",
    url: "https://example.com/job/1",
    appliedAt: new Date("2026-09-01T00:00:00.000Z"),
    notes: null,
    techStack: ["TypeScript", "NestJS"],
    location: null,
    workMode: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    createdAt: new Date("2026-09-01T00:00:00.000Z"),
    updatedAt: new Date("2026-09-02T00:00:00.000Z"),
    deletedAt: null,
    company: { id: "company-1", name: "Acme Inc" },
    tags: [{ id: "tag-1", name: "Remote", color: "GREEN" }],
  };

  const salaryRow: ApplicationWithCompany = {
    ...fakeRow,
    salaryMin: new Prisma.Decimal("60000"),
    salaryMax: new Prisma.Decimal("75000"),
    salaryCurrency: "EUR",
    salaryPeriod: "YEAR",
  };

  const fakeCompany: Company = {
    id: "company-1",
    name: "Acme Inc",
    website: null,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        {
          provide: ApplicationsRepository,
          useValue: {
            findManyByUserId: jest.fn(),
            findTechStacksByUserId: jest.fn(),
            findOwnedTagIds: jest.fn(),
            createApplication: jest.fn(),
            createApplications: jest.fn(),
            findDuplicateKeyFieldsByUserId: jest.fn().mockResolvedValue([]),
            findCompanyByName: jest.fn(),
            createCompany: jest.fn(),
            findByIdForUser: jest.fn(),
            updateApplication: jest.fn(),
            archiveApplication: jest.fn(),
            findArchivedByUserId: jest.fn(),
            findArchivedByIdForUser: jest.fn(),
            restoreApplication: jest.fn(),
            findStatsRowsByUserId: jest.fn(),
            findUserReminderOverrides: jest.fn().mockResolvedValue({ timeZone: null, staleDays: null }),
            findActivitiesByApplicationId: jest.fn(),
            createNote: jest.fn(),
            findNote: jest.fn(),
            deleteNote: jest.fn(),
          },
        },
        { provide: AppConfigService, useValue: { reminderStaleDays: 7, reminderTz: "Europe/Istanbul" } },
      ],
    }).compile();

    applicationsService = module.get(ApplicationsService);
    applicationsRepository = module.get(ApplicationsRepository);
  });

  afterEach(() => jest.clearAllMocks());

  describe("getStatsForUser", () => {
    it("computes stats from the user's rows using the configured stale threshold", async () => {
      const now = new Date("2026-11-06T12:00:00.000Z");
      applicationsRepository.findStatsRowsByUserId.mockResolvedValue([
        {
          status: "APPLIED",
          appliedAt: null,
          createdAt: new Date("2026-10-20T00:00:00.000Z"),
          updatedAt: new Date("2026-10-20T00:00:00.000Z"),
          reachedStatuses: [],
        },
        {
          status: "OFFER",
          appliedAt: new Date("2026-11-02T00:00:00.000Z"),
          createdAt: new Date("2026-11-02T00:00:00.000Z"),
          updatedAt: new Date("2026-11-05T00:00:00.000Z"),
          reachedStatuses: ["INTERVIEWING", "OFFER"],
        },
      ]);

      const stats = await applicationsService.getStatsForUser("user-1", now);

      expect(applicationsRepository.findStatsRowsByUserId).toHaveBeenCalledWith("user-1");
      expect(stats.total).toBe(2);
      expect(stats.byStatus).toMatchObject({ APPLIED: 1, OFFER: 1 });
      expect(stats.stale).toEqual({ count: 1, thresholdDays: 7 });
      expect(stats.weekly.at(-1)).toEqual({ weekStart: "2026-11-02", count: 1 });
    });

    it("uses the user's own stale threshold when set", async () => {
      applicationsRepository.findStatsRowsByUserId.mockResolvedValue([
        {
          status: "APPLIED",
          appliedAt: null,
          createdAt: new Date("2026-10-20T00:00:00.000Z"),
          updatedAt: new Date("2026-10-20T00:00:00.000Z"),
          reachedStatuses: [],
        },
      ]);
      applicationsRepository.findUserReminderOverrides.mockResolvedValue({ timeZone: null, staleDays: 30 });

      const stats = await applicationsService.getStatsForUser("user-1", new Date("2026-11-06T12:00:00.000Z"));

      expect(applicationsRepository.findUserReminderOverrides).toHaveBeenCalledWith("user-1");
      expect(stats.stale).toEqual({ count: 0, thresholdDays: 30 });
    });
  });

  describe("findAllForUser", () => {
    it("only asks the repository for the given user's applications", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1");

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith("user-1", {
        search: undefined,
        statuses: undefined,
        tech: undefined,
        tagId: undefined,
        workMode: undefined,
        dateFrom: undefined,
        dateBefore: undefined,
        salaryCurrency: undefined,
        salaryPeriod: undefined,
        salaryAtLeast: undefined,
        salaryAtMost: undefined,
      });
    });

    it("passes the salary filter through unchanged", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1", {
        salaryCurrency: "EUR",
        salaryPeriod: "YEAR",
        salaryAtLeast: "60000",
        salaryAtMost: "80000.50",
      });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({
          salaryCurrency: "EUR",
          salaryPeriod: "YEAR",
          salaryAtLeast: "60000",
          salaryAtMost: "80000.50",
        }),
      );
    });

    it("passes search, statuses, tech and work mode through unchanged", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1", {
        q: "acme",
        status: ["APPLIED", "OFFER"],
        tech: "React",
        workMode: "REMOTE",
      });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ search: "acme", statuses: ["APPLIED", "OFFER"], tech: "React", workMode: "REMOTE" }),
      );
    });

    it("passes the tag filter through as a tag id", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1", { tag: "tag-1" });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ tagId: "tag-1" }),
      );
    });

    it("turns from/to days into a UTC range that includes the whole `to` day", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1", { from: "2026-11-01", to: "2026-11-30" });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({
          dateFrom: new Date("2026-11-01T00:00:00.000Z"),
          dateBefore: new Date("2026-12-01T00:00:00.000Z"),
        }),
      );
    });

    it("leaves the other bound open when only one date is given", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([]);

      await applicationsService.findAllForUser("user-1", { to: "2026-12-31" });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ dateFrom: undefined, dateBefore: new Date("2027-01-01T00:00:00.000Z") }),
      );
    });

    it("maps db rows into the API shape, serializing dates and the embedded company", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([fakeRow]);

      const result = await applicationsService.findAllForUser("user-1");

      expect(result).toEqual([
        {
          id: "app-1",
          position: "Backend Engineer",
          status: "APPLIED",
          source: "LinkedIn",
          url: "https://example.com/job/1",
          appliedAt: "2026-09-01T00:00:00.000Z",
          notes: null,
          techStack: ["TypeScript", "NestJS"],
          location: null,
          workMode: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
          createdAt: "2026-09-01T00:00:00.000Z",
          updatedAt: "2026-09-02T00:00:00.000Z",
          company: { id: "company-1", name: "Acme Inc" },
          tags: [{ id: "tag-1", name: "Remote", color: "GREEN" }],
        },
      ]);
    });

    it("serializes location, work mode and Decimal salary amounts with two places", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([
        { ...salaryRow, location: "Berlin", workMode: "HYBRID", salaryMin: new Prisma.Decimal("60000.5") },
      ]);

      const [result] = await applicationsService.findAllForUser("user-1");

      expect(result).toMatchObject({
        location: "Berlin",
        workMode: "HYBRID",
        salaryMin: "60000.50",
        salaryMax: "75000.00",
        salaryCurrency: "EUR",
        salaryPeriod: "YEAR",
      });
    });

    it("maps a null appliedAt to null instead of throwing", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([{ ...fakeRow, appliedAt: null }]);

      const [result] = await applicationsService.findAllForUser("user-1");

      expect(result.appliedAt).toBeNull();
    });
  });

  describe("getTechStackOptions", () => {
    it("returns distinct entries sorted case-insensitively", async () => {
      applicationsRepository.findTechStacksByUserId.mockResolvedValue([
        { techStack: ["TypeScript", "react"] },
        { techStack: [] },
        { techStack: ["Go", "TypeScript", "React"] },
      ]);

      const options = await applicationsService.getTechStackOptions("user-1");

      expect(applicationsRepository.findTechStacksByUserId).toHaveBeenCalledWith("user-1");
      expect(options).toEqual(["Go", "react", "React", "TypeScript"]);
    });
  });

  describe("findOneForUser", () => {
    it("looks the application up scoped to the user and maps it into the API shape", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);

      const result = await applicationsService.findOneForUser("user-1", "app-1");

      expect(applicationsRepository.findByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(result).toEqual(
        expect.objectContaining({
          id: "app-1",
          appliedAt: "2026-09-01T00:00:00.000Z",
          company: { id: "company-1", name: "Acme Inc" },
        }),
      );
    });

    it("throws NotFoundException when the application doesn't exist or isn't the user's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.findOneForUser("user-1", "missing")).rejects.toThrow(NotFoundException);
    });
  });

  describe("findActivitiesForUser", () => {
    it("checks ownership, then maps the history into the API shape", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findActivitiesByApplicationId.mockResolvedValue([
        {
          id: "act-2",
          type: "STATUS_CHANGE",
          description: "Status changed from Applied to Interviewing",
          fromStatus: "APPLIED",
          toStatus: "INTERVIEWING",
          createdAt: new Date("2026-09-03T00:00:00.000Z"),
        },
      ]);

      const result = await applicationsService.findActivitiesForUser("user-1", "app-1");

      expect(applicationsRepository.findByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(applicationsRepository.findActivitiesByApplicationId).toHaveBeenCalledWith("app-1");
      expect(result).toEqual([
        {
          id: "act-2",
          type: "STATUS_CHANGE",
          description: "Status changed from Applied to Interviewing",
          fromStatus: "APPLIED",
          toStatus: "INTERVIEWING",
          createdAt: "2026-09-03T00:00:00.000Z",
        },
      ]);
    });

    it("throws NotFoundException without reading history when the application isn't the user's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.findActivitiesForUser("user-1", "app-1")).rejects.toThrow(NotFoundException);
      expect(applicationsRepository.findActivitiesByApplicationId).not.toHaveBeenCalled();
    });
  });

  describe("addNote", () => {
    it("checks ownership, then stores the note and returns it as an activity", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.createNote.mockResolvedValue({
        id: "note-1",
        type: "NOTE",
        description: "Called the recruiter",
        fromStatus: null,
        toStatus: null,
        createdAt: new Date("2026-11-09T10:00:00.000Z"),
      });

      const result = await applicationsService.addNote("user-1", "app-1", { text: "Called the recruiter" });

      expect(applicationsRepository.findByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(applicationsRepository.createNote).toHaveBeenCalledWith("app-1", "Called the recruiter");
      expect(result).toEqual(
        expect.objectContaining({ id: "note-1", type: "NOTE", createdAt: "2026-11-09T10:00:00.000Z" }),
      );
    });

    it("throws NotFoundException without writing when the application isn't the user's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.addNote("user-1", "app-1", { text: "Hi" })).rejects.toThrow(NotFoundException);
      expect(applicationsRepository.createNote).not.toHaveBeenCalled();
    });
  });

  describe("removeNote", () => {
    it("deletes a note that belongs to the user's application", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findNote.mockResolvedValue({ id: "note-1" });

      await applicationsService.removeNote("user-1", "app-1", "note-1");

      expect(applicationsRepository.findNote).toHaveBeenCalledWith("app-1", "note-1");
      expect(applicationsRepository.deleteNote).toHaveBeenCalledWith("note-1");
    });

    it("throws NotFoundException when the id isn't a note on that application", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findNote.mockResolvedValue(null);

      await expect(applicationsService.removeNote("user-1", "app-1", "status-change-1")).rejects.toThrow(
        NotFoundException,
      );
      expect(applicationsRepository.deleteNote).not.toHaveBeenCalled();
    });

    it("throws NotFoundException when the application isn't the user's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.removeNote("user-1", "app-1", "note-1")).rejects.toThrow(NotFoundException);
      expect(applicationsRepository.findNote).not.toHaveBeenCalled();
    });
  });

  describe("create", () => {
    const input = {
      position: "Backend Engineer",
      companyName: "Acme Inc",
    };

    it("reuses an existing company instead of creating a duplicate", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue({
        id: "company-1",
        name: "Acme Inc",
        website: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", input);

      expect(applicationsRepository.findCompanyByName).toHaveBeenCalledWith("Acme Inc");
      expect(applicationsRepository.createCompany).not.toHaveBeenCalled();
      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "user-1", companyId: "company-1", position: "Backend Engineer" }),
      );
    });

    it("connects the user's tags", async () => {
      applicationsRepository.findOwnedTagIds.mockResolvedValue(["tag-1", "tag-2"]);
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", { ...input, tagIds: ["tag-1", "tag-2"] });

      expect(applicationsRepository.findOwnedTagIds).toHaveBeenCalledWith("user-1", ["tag-1", "tag-2"]);
      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ tags: { connect: [{ id: "tag-1" }, { id: "tag-2" }] } }),
      );
    });

    it("rejects a tag that isn't the user's before creating anything", async () => {
      applicationsRepository.findOwnedTagIds.mockResolvedValue(["tag-1"]);

      const error = await applicationsService.create("user-1", { ...input, tagIds: ["tag-1", "tag-9"] }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        formErrors: [],
        fieldErrors: { tagIds: ["Unknown tag; reload the page and try again"] },
      });
      expect(applicationsRepository.createCompany).not.toHaveBeenCalled();
      expect(applicationsRepository.createApplication).not.toHaveBeenCalled();
    });

    it("doesn't look up or connect tags when none are given", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", input);

      expect(applicationsRepository.findOwnedTagIds).not.toHaveBeenCalled();
      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(expect.not.objectContaining({ tags: expect.anything() }));
    });

    it("records the initial status as the first history entry", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", { ...input, status: "INTERVIEWING" });

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "INTERVIEWING",
          activities: {
            create: { type: "APPLICATION_CREATED", toStatus: "INTERVIEWING", description: "Added as Interviewing" },
          },
        }),
      );
    });

    it("defaults the initial status to APPLIED in both the row and its history", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", input);

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "APPLIED",
          activities: { create: expect.objectContaining({ toStatus: "APPLIED" }) },
        }),
      );
    });

    it("creates the company when no match exists", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(null);
      applicationsRepository.createCompany.mockResolvedValue({
        id: "company-2",
        name: "New Co",
        website: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      applicationsRepository.createApplication.mockResolvedValue({
        ...fakeRow,
        companyId: "company-2",
        company: { id: "company-2", name: "New Co" },
      });

      await applicationsService.create("user-1", { position: "Backend Engineer", companyName: "New Co" });

      expect(applicationsRepository.createCompany).toHaveBeenCalledWith("New Co");
      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ companyId: "company-2" }),
      );
    });

    it("defaults optional fields (status, source, url, appliedAt, notes) sensibly", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(null);
      applicationsRepository.createCompany.mockResolvedValue({
        id: "company-1",
        name: "Acme Inc",
        website: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", input);

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "APPLIED",
          source: null,
          url: null,
          appliedAt: null,
          notes: null,
          techStack: [],
          location: null,
          workMode: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
        }),
      );
    });

    it("stores location, work mode and salary, keeping amounts as exact strings", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(salaryRow);

      await applicationsService.create("user-1", {
        ...input,
        location: "Berlin",
        workMode: "REMOTE",
        salaryMin: "60000",
        salaryMax: "75000.50",
        salaryCurrency: "EUR",
        salaryPeriod: "YEAR",
      });

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          location: "Berlin",
          workMode: "REMOTE",
          salaryMin: "60000",
          salaryMax: "75000.50",
          salaryCurrency: "EUR",
          salaryPeriod: "YEAR",
        }),
      );
    });

    it("drops a currency and period that come without any amount", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", { ...input, salaryCurrency: "EUR", salaryPeriod: "YEAR" });

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ salaryCurrency: null, salaryPeriod: null }),
      );
    });

    it("passes a provided techStack through to the repository", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", { ...input, techStack: ["TypeScript", "NestJS"] });

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ techStack: ["TypeScript", "NestJS"] }),
      );
    });

    it("converts a provided appliedAt string into a Date for Prisma", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(null);
      applicationsRepository.createCompany.mockResolvedValue({
        id: "company-1",
        name: "Acme Inc",
        website: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      await applicationsService.create("user-1", { ...input, appliedAt: "2026-09-01T00:00:00.000Z" });

      expect(applicationsRepository.createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ appliedAt: new Date("2026-09-01T00:00:00.000Z") }),
      );
    });

    it("returns the created application mapped into the API shape", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue({
        id: "company-1",
        name: "Acme Inc",
        website: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      applicationsRepository.createApplication.mockResolvedValue(fakeRow);

      const result = await applicationsService.create("user-1", input);

      expect(result).toEqual({
        id: "app-1",
        position: "Backend Engineer",
        status: "APPLIED",
        source: "LinkedIn",
        url: "https://example.com/job/1",
        appliedAt: "2026-09-01T00:00:00.000Z",
        notes: null,
        techStack: ["TypeScript", "NestJS"],
        location: null,
        workMode: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-02T00:00:00.000Z",
        company: { id: "company-1", name: "Acme Inc" },
        tags: [{ id: "tag-1", name: "Remote", color: "GREEN" }],
      });
    });
  });

  describe("update", () => {
    it("throws NotFoundException when the application doesn't exist or isn't the caller's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.update("user-1", "app-1", { status: "OFFER" })).rejects.toThrow(
        NotFoundException,
      );
      expect(applicationsRepository.updateApplication).not.toHaveBeenCalled();
    });

    it("looks the application up scoped to the calling user", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { status: "OFFER" });

      expect(applicationsRepository.findByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
    });

    it("only forwards fields that were actually sent, leaving the rest untouched", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, position: "Staff Engineer" });

      await applicationsService.update("user-1", "app-1", { position: "Staff Engineer" });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { position: "Staff Engineer" });
    });

    it("records a status change in the history alongside the update", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, status: "INTERVIEWING" });

      await applicationsService.update("user-1", "app-1", { status: "INTERVIEWING" });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", {
        status: "INTERVIEWING",
        activities: {
          create: {
            type: "STATUS_CHANGE",
            fromStatus: "APPLIED",
            toStatus: "INTERVIEWING",
            description: "Status changed from Applied to Interviewing",
          },
        },
      });
    });

    it("doesn't record history when the status sent is the current one", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { status: "APPLIED" });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { status: "APPLIED" });
    });

    it("forwards an explicit null to clear a nullable field", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, notes: null });

      await applicationsService.update("user-1", "app-1", { notes: null });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { notes: null });
    });

    it("replaces techStack when it is sent", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, techStack: ["Go"] });

      const result = await applicationsService.update("user-1", "app-1", { techStack: ["Go"] });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { techStack: ["Go"] });
      expect(result.techStack).toEqual(["Go"]);
    });

    it("converts a provided appliedAt string into a Date, and an explicit null into null", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { appliedAt: "2026-09-05T00:00:00.000Z" });
      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", {
        appliedAt: new Date("2026-09-05T00:00:00.000Z"),
      });

      await applicationsService.update("user-1", "app-1", { appliedAt: null });
      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { appliedAt: null });
    });

    it("resolves a new companyName through find-or-create and sets companyId", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findCompanyByName.mockResolvedValue(null);
      applicationsRepository.createCompany.mockResolvedValue({ ...fakeCompany, id: "company-2", name: "New Co" });
      applicationsRepository.updateApplication.mockResolvedValue({
        ...fakeRow,
        companyId: "company-2",
        company: { id: "company-2", name: "New Co" },
      });

      await applicationsService.update("user-1", "app-1", { companyName: "New Co" });

      expect(applicationsRepository.createCompany).toHaveBeenCalledWith("New Co");
      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { companyId: "company-2" });
    });

    it("forwards location and work mode, including null to clear them", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { location: "Munich", workMode: null });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", {
        location: "Munich",
        workMode: null,
      });
    });

    it("merges a partial salary patch with the stored salary", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(salaryRow);
      applicationsRepository.updateApplication.mockResolvedValue(salaryRow);

      await applicationsService.update("user-1", "app-1", { salaryMax: "80000" });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", {
        salaryMin: "60000.00",
        salaryMax: "80000",
        salaryCurrency: "EUR",
        salaryPeriod: "YEAR",
      });
    });

    it("rejects a new maximum below the stored minimum without writing", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(salaryRow);

      const update = applicationsService.update("user-1", "app-1", { salaryMax: "50000" });

      await expect(update).rejects.toThrow(BadRequestException);
      await expect(update).rejects.toMatchObject({
        response: { formErrors: [], fieldErrors: { salaryMax: [expect.any(String)] } },
      });
      expect(applicationsRepository.updateApplication).not.toHaveBeenCalled();
    });

    it("rejects an amount when no currency is stored or sent", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);

      await expect(applicationsService.update("user-1", "app-1", { salaryMin: "50000" })).rejects.toThrow(
        BadRequestException,
      );
      expect(applicationsRepository.updateApplication).not.toHaveBeenCalled();
    });

    it("clears currency and period when both amounts are cleared", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(salaryRow);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { salaryMin: null, salaryMax: null });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", {
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
      });
    });

    it("replaces the tags with `set` when tagIds is sent", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findOwnedTagIds.mockResolvedValue(["tag-2"]);
      applicationsRepository.updateApplication.mockResolvedValue(fakeRow);

      await applicationsService.update("user-1", "app-1", { tagIds: ["tag-2"] });

      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { tags: { set: [{ id: "tag-2" }] } });
    });

    it("removes every tag for an empty tagIds", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, tags: [] });

      await applicationsService.update("user-1", "app-1", { tagIds: [] });

      expect(applicationsRepository.findOwnedTagIds).not.toHaveBeenCalled();
      expect(applicationsRepository.updateApplication).toHaveBeenCalledWith("app-1", { tags: { set: [] } });
    });

    it("rejects a tag that isn't the user's without updating", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.findOwnedTagIds.mockResolvedValue([]);

      await expect(applicationsService.update("user-1", "app-1", { tagIds: ["tag-9"] })).rejects.toThrow(BadRequestException);
      expect(applicationsRepository.updateApplication).not.toHaveBeenCalled();
    });

    it("returns the updated application mapped into the API shape", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);
      applicationsRepository.updateApplication.mockResolvedValue({ ...fakeRow, position: "Staff Engineer" });

      const result = await applicationsService.update("user-1", "app-1", { position: "Staff Engineer" });

      expect(result.position).toBe("Staff Engineer");
      expect(result.company).toEqual({ id: "company-1", name: "Acme Inc" });
    });
  });

  describe("remove", () => {
    it("throws NotFoundException when the application doesn't exist or isn't the caller's", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.remove("user-1", "app-1")).rejects.toThrow(NotFoundException);
      expect(applicationsRepository.archiveApplication).not.toHaveBeenCalled();
    });

    it("looks the application up scoped to the calling user before deleting", async () => {
      applicationsRepository.findByIdForUser.mockResolvedValue(fakeRow);

      await applicationsService.remove("user-1", "app-1");

      expect(applicationsRepository.findByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(applicationsRepository.archiveApplication).toHaveBeenCalledWith("app-1");
    });
  });

  describe("exportCsv", () => {
    it("exports the filtered list as CSV", async () => {
      applicationsRepository.findManyByUserId.mockResolvedValue([fakeRow]);

      const csv = await applicationsService.exportCsv("user-1", { status: ["APPLIED"] });

      expect(applicationsRepository.findManyByUserId).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ statuses: ["APPLIED"] }),
      );
      const lines = csv.replace("\uFEFF", "").trimEnd().split("\r\n");
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/^Backend Engineer,Acme Inc,APPLIED,LinkedIn,/);
    });
  });

  describe("importCsv", () => {
    it("rejects the whole file and writes nothing when any row is invalid", async () => {
      const csv = "position,company\nDev,Acme\n,Acme\n";

      const error = await applicationsService.importCsv("user-1", csv).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        rows: [{ row: 3, messages: ["position: Required"] }],
      });
      expect(applicationsRepository.findCompanyByName).not.toHaveBeenCalled();
      expect(applicationsRepository.createApplications).not.toHaveBeenCalled();
    });

    it("creates new rows with an 'Imported as' history entry", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplications.mockResolvedValue(1);

      const result = await applicationsService.importCsv(
        "user-1",
        "position,company,status,appliedAt,techStack\nDev,Acme Inc,offer,2026-11-02,Go; Rust\n",
      );

      expect(result).toEqual({ imported: 1, skippedDuplicates: 0 });
      expect(applicationsRepository.createApplications).toHaveBeenCalledWith([
        {
          userId: "user-1",
          companyId: "company-1",
          position: "Dev",
          status: "OFFER",
          source: null,
          url: null,
          appliedAt: new Date("2026-11-02T00:00:00.000Z"),
          notes: null,
          techStack: ["Go", "Rust"],
          location: null,
          workMode: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
          activities: { create: { type: "APPLICATION_CREATED", toStatus: "OFFER", description: "Imported as Offer" } },
        },
      ]);
    });

    it("skips rows matching an existing application or an earlier row, ignoring case and time of day", async () => {
      applicationsRepository.findDuplicateKeyFieldsByUserId.mockResolvedValue([
        { position: "Backend Engineer", appliedAt: new Date("2026-09-01T00:00:00.000Z"), company: { name: "Acme Inc" } },
        { position: "No Date", appliedAt: null, company: { name: "Acme Inc" } },
      ]);
      applicationsRepository.findCompanyByName.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplications.mockResolvedValue(1);

      const csv = [
        "position,company,appliedAt",
        "backend engineer,ACME INC,2026-09-01T15:00:00.000Z", // existing (same day)
        "no date,acme inc,", // existing (both undated)
        "No Date,Acme Inc,2026-09-01", // new: dated, the existing one isn't
        "no date,ACME INC,2026-09-01", // same as the previous row
      ].join("\n");
      const result = await applicationsService.importCsv("user-1", csv);

      expect(result).toEqual({ imported: 1, skippedDuplicates: 3 });
      expect(applicationsRepository.createApplications).toHaveBeenCalledWith([
        expect.objectContaining({ position: "No Date", appliedAt: new Date("2026-09-01T00:00:00.000Z") }),
      ]);
    });

    it("looks up each company once and skips the write when everything is a duplicate", async () => {
      applicationsRepository.findCompanyByName.mockResolvedValue(null);
      applicationsRepository.createCompany.mockResolvedValue(fakeCompany);
      applicationsRepository.createApplications.mockResolvedValue(2);

      await applicationsService.importCsv("user-1", "position,company\nA,Acme\nB,acme\n");
      expect(applicationsRepository.findCompanyByName).toHaveBeenCalledTimes(1);
      expect(applicationsRepository.createCompany).toHaveBeenCalledTimes(1);

      applicationsRepository.findDuplicateKeyFieldsByUserId.mockResolvedValue([
        { position: "A", appliedAt: null, company: { name: "Acme" } },
      ]);
      applicationsRepository.createApplications.mockClear();
      const result = await applicationsService.importCsv("user-1", "position,company\nA,Acme\n");
      expect(result).toEqual({ imported: 0, skippedDuplicates: 1 });
      expect(applicationsRepository.createApplications).not.toHaveBeenCalled();
    });
  });

  describe("findArchivedForUser", () => {
    it("maps rows with their archive time", async () => {
      const deletedAt = new Date("2026-11-10T12:00:00.000Z");
      applicationsRepository.findArchivedByUserId.mockResolvedValue([{ ...fakeRow, deletedAt }]);

      const result = await applicationsService.findArchivedForUser("user-1");

      expect(applicationsRepository.findArchivedByUserId).toHaveBeenCalledWith("user-1");
      expect(result).toEqual([
        expect.objectContaining({ id: "app-1", company: { id: "company-1", name: "Acme Inc" }, archivedAt: deletedAt.toISOString() }),
      ]);
    });
  });

  describe("restore", () => {
    it("restores an archived application of the user", async () => {
      applicationsRepository.findArchivedByIdForUser.mockResolvedValue({ id: "app-1" });
      applicationsRepository.restoreApplication.mockResolvedValue(fakeRow);

      const result = await applicationsService.restore("user-1", "app-1");

      expect(applicationsRepository.findArchivedByIdForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(applicationsRepository.restoreApplication).toHaveBeenCalledWith("app-1");
      expect(result.id).toBe("app-1");
    });

    it("throws NotFoundException when it isn't archived, doesn't exist or isn't the user's", async () => {
      applicationsRepository.findArchivedByIdForUser.mockResolvedValue(null);

      await expect(applicationsService.restore("user-1", "app-1")).rejects.toBeInstanceOf(NotFoundException);
      expect(applicationsRepository.restoreApplication).not.toHaveBeenCalled();
    });
  });
});
